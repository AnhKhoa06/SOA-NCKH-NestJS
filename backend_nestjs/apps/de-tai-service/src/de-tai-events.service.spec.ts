import {
  buildEventEnvelope,
  EVENT_CATALOG,
  ProcessedEvent,
  QUEUES,
  RabbitMqService,
} from '@app/events';
import { Repository } from 'typeorm';
import { DangKyBanSao } from './dang-ky-ban-sao.entity';
import { DeTaiEventsService } from './de-tai-events.service';
import { DeTai } from './de-tai.entity';

const { EV_06, EV_07, EV_08, EV_09, EV_13 } = EVENT_CATALOG;

function event(
  type: { eventType: string },
  seconds: number,
  data: Record<string, unknown>,
  version = 1,
) {
  return {
    ...buildEventEnvelope({
      eventType: type.eventType,
      producer: type === EV_13 ? 'ai-service' : 'dang-ky-service',
      data: { maDeTai: 1, ...data },
      version,
    }),
    occurredAt: new Date(Date.UTC(2026, 10, 5, 0, 0, seconds)).toISOString(),
  };
}

function setup() {
  const topic = {
    aiEventVersion: null,
    aiEventOccurredAt: null,
    soDaDuyet: 0,
  } as Partial<DeTai>;
  const registrations = new Map<number, DangKyBanSao>();
  const processed = new Set<string>();
  const manager = {
    findOne: jest.fn(async () => topic),
    findOneBy: jest.fn(async (_, { maDangKy }) => registrations.get(maDangKy)),
    countBy: jest.fn(
      async (_, { maDeTai, trangThai }) =>
        [...registrations.values()].filter(
          (row) => row.maDeTai === maDeTai && row.trangThai === trangThai,
        ).length,
    ),
    save: jest.fn(async (_, row: DangKyBanSao) =>
      registrations.set(row.maDangKy, row),
    ),
    update: jest.fn(async (_, __, changes: Partial<DeTai>) =>
      Object.assign(topic, changes),
    ),
    existsBy: jest.fn(async (_, { eventId }) => processed.has(eventId)),
    insert: jest.fn(async (_, { eventId }) => processed.add(eventId)),
  };
  const repo = {
    manager: {
      transaction: (task: (context: typeof manager) => unknown) =>
        task(manager),
    },
  } as unknown as Repository<DeTai>;
  const rabbit = {
    consume: jest.fn().mockResolvedValue(true),
    ensureChannel: jest.fn().mockResolvedValue({}),
  };
  const service = new DeTaiEventsService(
    repo,
    rabbit as unknown as RabbitMqService,
  );
  return { service, manager, topic, registrations, rabbit };
}

describe('DeTaiEventsService', () => {
  it('đăng ký một consumer q.topic với đủ năm routing key', async () => {
    const { service, rabbit } = setup();
    try {
      await service.onModuleInit();
      expect(rabbit.consume).toHaveBeenCalledWith(
        QUEUES.TOPIC,
        [EV_06, EV_07, EV_08, EV_09, EV_13].map((type) => type.routingKey),
        expect.any(Function),
      );
    } finally {
      service.onModuleDestroy();
    }
  });

  it('đếm theo từng đăng ký và bỏ qua bản lặp, bản cũ đến sau', async () => {
    const { service, topic, registrations, manager } = setup();
    const approval = event(EV_07, 5, { maDangKy: 1 });
    await service.handle(approval);
    await service.handle(approval);
    await service.handle(event(EV_06, 5, { maDangKy: 1 }));
    await service.handle(event(EV_07, 2, { maDangKy: 2 }));
    await service.handle(event(EV_08, 6, { maDangKy: 3 }));
    await service.handle(event(EV_06, 7, { maDangKy: 4 }));
    await service.handle(event(EV_09, 7, { maDangKy: 4 }));

    expect(topic.soDaDuyet).toBe(2);
    expect(registrations.get(3)?.trangThai).toBe('BI_TU_CHOI');
    expect(registrations.get(4)?.trangThai).toBe('DA_HUY');
    expect(manager.insert).toHaveBeenCalledTimes(6);
    expect(manager.insert).toHaveBeenCalledWith(ProcessedEvent, {
      eventId: approval.eventId,
      eventType: EV_07.eventType,
    });
  });

  it('giữ EV-13 mới nhất theo version rồi occurredAt', async () => {
    const { service, topic } = setup();
    await service.handle(
      event(EV_13, 4, { mucTrung: 'CAO', diemCaoNhat: 0.9876 }, 2),
    );
    await service.handle(event(EV_13, 8, { mucTrung: 'THAP' }, 1));
    await service.handle(event(EV_13, 2, { mucTrung: 'THAP' }, 2));
    expect(topic).toMatchObject({ mucTrung: 'CAO', diemTuongDongMax: 0.988 });

    await service.handle(
      event(EV_13, 5, { mucTrung: 'TRUNG_BINH', diemCaoNhat: 0.65 }, 2),
    );
    expect(topic).toMatchObject({
      mucTrung: 'TRUNG_BINH',
      diemTuongDongMax: 0.65,
    });
  });

  it('không ghi nhận đã xử lý nếu ghi bản sao thất bại', async () => {
    const { service, manager } = setup();
    manager.update.mockRejectedValueOnce(new Error('DB unavailable'));
    const approval = event(EV_07, 4, { maDangKy: 2 });
    await expect(service.handle(approval)).rejects.toThrow('DB unavailable');
    expect(manager.insert).not.toHaveBeenCalled();
  });
});
