import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { buildEventEnvelope, EventEnvelope } from './event-envelope';
import { OutboxEvent } from './outbox-event.entity';
import { RabbitMqService } from './rabbitmq.service';

export interface EnqueueEventInput<T = Record<string, unknown>> {
  eventType: string;
  routingKey: string;
  producer: string;
  data: T;
  correlationId?: string | null;
  version?: number;
}

const MAX_OUTBOX_ATTEMPTS = 10;

/**
 * Transactional Outbox publisher: persists events in the caller's DB transaction
 * and flushes pending rows to RabbitMQ in the background.
 */
@Injectable()
export class OutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxService.name);
  private timer: NodeJS.Timeout | null = null;
  private flushing = false;

  constructor(
    @InjectRepository(OutboxEvent)
    private readonly outboxRepo: Repository<OutboxEvent>,
    private readonly rabbit: RabbitMqService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.flushPending();
    }, 3000);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Persist an event into OutboxEvent using the provided EntityManager (same transaction)
   * or the default repository.
   */
  async enqueue<T = Record<string, unknown>>(
    input: EnqueueEventInput<T>,
    manager?: EntityManager,
  ): Promise<OutboxEvent> {
    const envelope = buildEventEnvelope({
      eventType: input.eventType,
      producer: input.producer,
      data: input.data,
      correlationId: input.correlationId,
      version: input.version,
    });

    const repo = manager ? manager.getRepository(OutboxEvent) : this.outboxRepo;
    const record = repo.create({
      id: envelope.eventId,
      eventType: envelope.eventType,
      routingKey: input.routingKey,
      payload: JSON.stringify(envelope),
      status: 'PENDING',
      attempts: 0,
      lastError: null,
      sentAt: null,
    });
    return repo.save(record);
  }

  /**
   * Enqueue an event and immediately attempt to flush it (best-effort; never throws).
   */
  async enqueueAndFlush<T = Record<string, unknown>>(
    input: EnqueueEventInput<T>,
    manager?: EntityManager,
  ): Promise<void> {
    try {
      await this.enqueue(input, manager);
      await this.flushPending();
    } catch (err) {
      this.logger.warn(
        `Outbox enqueue/flush warning (${input.eventType}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async flushPending(): Promise<number> {
    if (this.flushing) return 0;
    this.flushing = true;
    let sentCount = 0;

    try {
      const pending = await this.outboxRepo.find({
        where: { status: In(['PENDING']) },
        order: { createdAt: 'ASC' },
        take: 50,
      });

      for (const row of pending) {
        let envelope: EventEnvelope;
        try {
          envelope = JSON.parse(row.payload) as EventEnvelope;
        } catch (err) {
          row.status = 'FAILED';
          row.lastError = `Invalid JSON payload: ${String(err)}`;
          await this.outboxRepo.save(row);
          continue;
        }

        const ok = await this.rabbit.publish(row.routingKey, envelope);
        if (ok) {
          row.status = 'SENT';
          row.sentAt = new Date();
          row.lastError = null;
          sentCount += 1;
        } else {
          row.attempts += 1;
          row.lastError = 'RabbitMQ publish failed or unavailable';
          if (row.attempts >= MAX_OUTBOX_ATTEMPTS) {
            row.status = 'FAILED';
          }
        }
        await this.outboxRepo.save(row);
      }
    } catch (err) {
      this.logger.warn(
        `Outbox flush error: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.flushing = false;
    }

    return sentCount;
  }
}
