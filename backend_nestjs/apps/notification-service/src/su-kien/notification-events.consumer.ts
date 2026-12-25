import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  EVENT_CATALOG,
  EventEnvelope,
  QUEUES,
  RabbitMqService,
} from '@app/events';
import { EventHandlerService } from './event-handler.service';

const NOTIFICATION_ROUTING_KEYS = [
  EVENT_CATALOG.EV_02,
  EVENT_CATALOG.EV_03,
  EVENT_CATALOG.EV_04,
  EVENT_CATALOG.EV_06,
  EVENT_CATALOG.EV_07,
  EVENT_CATALOG.EV_08,
  EVENT_CATALOG.EV_10,
  EVENT_CATALOG.EV_11,
  EVENT_CATALOG.EV_13,
  EVENT_CATALOG.EV_14,
  EVENT_CATALOG.EV_15,
  EVENT_CATALOG.EV_16,
  EVENT_CATALOG.EV_17,
  EVENT_CATALOG.EV_18,
].map((ev) => ev.routingKey);

@Injectable()
export class NotificationEventsConsumer
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationEventsConsumer.name);
  private channel: Awaited<ReturnType<RabbitMqService['ensureChannel']>> = null;
  private subscribing = false;
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly rabbit: RabbitMqService,
    private readonly eventHandler: EventHandlerService,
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
        const ok = await this.rabbit.consume(
          QUEUES.NOTIFICATION,
          NOTIFICATION_ROUTING_KEYS,
          (event: EventEnvelope) => this.handle(event),
        );
        if (ok) {
          this.channel = channel;
          this.logger.log(
            `Đã đăng ký lắng nghe ${QUEUES.NOTIFICATION} (${NOTIFICATION_ROUTING_KEYS.length} routing keys)`,
          );
        }
      }
    } catch (err) {
      this.logger.warn(
        `Không thể đăng ký nghe ${QUEUES.NOTIFICATION}: ${String(err)}`,
      );
    } finally {
      this.subscribing = false;
    }
  }

  private async handle(event: EventEnvelope): Promise<void> {
    await this.eventHandler.handleEvent({
      eventId: event.eventId,
      eventType: event.eventType,
      version: event.version,
      occurredAt: event.occurredAt,
      producer: event.producer,
      correlationId: event.correlationId ?? undefined,
      data: (event.data ?? {}) as Record<string, any>,
    });
  }
}
