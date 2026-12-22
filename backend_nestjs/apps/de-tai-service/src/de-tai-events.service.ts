import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EVENT_CATALOG,
  EventEnvelope,
  ProcessedEvent,
  QUEUES,
  RabbitMqService,
} from '@app/events';
import { Repository } from 'typeorm';
import { DangKyBanSao } from './dang-ky-ban-sao.entity';
import { DeTai } from './de-tai.entity';

const registrationStatuses = new Map<string, string>([
  [EVENT_CATALOG.EV_06.eventType, 'CHO_DUYET'],
  [EVENT_CATALOG.EV_07.eventType, 'DA_DUYET'],
  [EVENT_CATALOG.EV_08.eventType, 'BI_TU_CHOI'],
  [EVENT_CATALOG.EV_09.eventType, 'DA_HUY'],
]);
const routingKeys = [
  EVENT_CATALOG.EV_06,
  EVENT_CATALOG.EV_07,
  EVENT_CATALOG.EV_08,
  EVENT_CATALOG.EV_09,
  EVENT_CATALOG.EV_13,
].map((event) => event.routingKey);

function isNewer(
  version: number,
  occurredAt: Date,
  previousVersion: number,
  previousAt: Date,
) {
  return (
    version > previousVersion ||
    (version === previousVersion && occurredAt > previousAt)
  );
}

@Injectable()
export class DeTaiEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeTaiEventsService.name);
  private channel: Awaited<ReturnType<RabbitMqService['ensureChannel']>> = null;
  private subscribing = false;
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    @InjectRepository(DeTai)
    private readonly topics: Repository<DeTai>,
    private readonly rabbit: RabbitMqService,
  ) {}

  async onModuleInit() {
    await this.subscribe();
    this.timer = setInterval(() => void this.subscribe(), 5000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async subscribe() {
    if (this.subscribing) return;
    this.subscribing = true;
    try {
      const channel = await this.rabbit.ensureChannel();
      if (channel && channel !== this.channel) {
        if (
          await this.rabbit.consume(QUEUES.TOPIC, routingKeys, (event) =>
            this.handle(event),
          )
        ) {
          this.channel = channel;
        }
      }
    } catch (error) {
      this.logger.warn(
        `Không thể đăng ký nghe ${QUEUES.TOPIC}: ${String(error)}`,
      );
    } finally {
      this.subscribing = false;
    }
  }

  async handle(event: EventEnvelope): Promise<void> {
    const data = event?.data;
    const maDeTai = Number(data?.maDeTai);
    const version = event?.version;
    const occurredAt = new Date(event?.occurredAt);
    const status = registrationStatuses.get(event?.eventType);
    const isAiResult = event?.eventType === EVENT_CATALOG.EV_13.eventType;
    if (!status && !isAiResult) return;

    const maDangKy = Number(data?.maDangKy);
    const mucTrung = String(data?.mucTrung ?? '')
      .trim()
      .toUpperCase();
    if (
      typeof event.eventId !== 'string' ||
      !event.eventId ||
      event.eventId.length > 36 ||
      !Number.isSafeInteger(maDeTai) ||
      maDeTai <= 0 ||
      !Number.isInteger(version) ||
      version <= 0 ||
      version > 2147483647 ||
      !Number.isFinite(occurredAt.getTime()) ||
      (status && (!Number.isSafeInteger(maDangKy) || maDangKy <= 0)) ||
      (isAiResult && !['THAP', 'TRUNG_BINH', 'CAO'].includes(mucTrung))
    ) {
      throw new Error(`Dữ liệu sự kiện không hợp lệ: ${event.eventType}`);
    }

    await this.topics.manager.transaction(async (manager) => {
      // Serialize both projections for one topic, including the derived registration count.
      const topic = await manager.findOne(DeTai, {
        select: {
          maDeTai: true,
          aiEventVersion: true,
          aiEventOccurredAt: true,
        },
        where: { maDeTai, daXoa: false },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !topic ||
        (await manager.existsBy(ProcessedEvent, { eventId: event.eventId }))
      )
        return;

      if (status) {
        const previous = await manager.findOneBy(DangKyBanSao, { maDangKy });
        const terminalAtSameTime =
          previous?.trangThai === 'CHO_DUYET' &&
          status !== 'CHO_DUYET' &&
          version === previous.version &&
          occurredAt.getTime() === previous.occurredAt.getTime();
        if (
          !previous ||
          (previous.maDeTai === maDeTai &&
            (terminalAtSameTime ||
              isNewer(
                version,
                occurredAt,
                previous.version,
                previous.occurredAt,
              )))
        ) {
          await manager.save(DangKyBanSao, {
            maDangKy,
            maDeTai,
            trangThai: status,
            version,
            occurredAt,
          });
          const soDaDuyet = await manager.countBy(DangKyBanSao, {
            maDeTai,
            trangThai: 'DA_DUYET',
          });
          await manager.update(DeTai, maDeTai, { soDaDuyet });
        }
      } else if (
        topic.aiEventOccurredAt === null ||
        isNewer(
          version,
          occurredAt,
          topic.aiEventVersion ?? 0,
          topic.aiEventOccurredAt,
        )
      ) {
        const rawScore = data.diemCaoNhat;
        const score = rawScore == null ? NaN : Number(rawScore);
        await manager.update(DeTai, maDeTai, {
          mucTrung,
          diemTuongDongMax:
            score >= 0 && score <= 1 ? Math.round(score * 1000) / 1000 : null,
          aiEventVersion: version,
          aiEventOccurredAt: occurredAt,
        });
      }

      await manager.insert(ProcessedEvent, {
        eventId: event.eventId,
        eventType: event.eventType,
      });
    });
  }
}
