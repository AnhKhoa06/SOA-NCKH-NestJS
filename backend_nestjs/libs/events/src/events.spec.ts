import { EVENT_CATALOG, buildEventEnvelope } from './event-envelope';
import { IdempotentConsumerService } from './idempotent-consumer.service';
import { OutboxService } from './outbox.service';

describe('libs/events', () => {
  it('builds standardized event envelope', () => {
    const env = buildEventEnvelope({
      eventType: EVENT_CATALOG.EV_06.eventType,
      producer: 'dang-ky-service',
      correlationId: 'corr-abc',
      data: { maDangKy: 12, maSV: 'SV001', maDeTai: 1 },
    });

    expect(env.eventId).toBeTruthy();
    expect(env.eventType).toBe('DangKyDuocTao');
    expect(env.version).toBe(1);
    expect(env.producer).toBe('dang-ky-service');
    expect(env.correlationId).toBe('corr-abc');
    expect(env.data).toEqual({ maDangKy: 12, maSV: 'SV001', maDeTai: 1 });
  });

  it('OutboxService enqueues and flushes pending events', async () => {
    const saved: any[] = [];
    const repo = {
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => {
        saved.push(x);
        return x;
      }),
      find: jest.fn(async () => saved.filter((x) => x.status === 'PENDING')),
    };
    const rabbit = {
      publish: jest.fn().mockResolvedValue(true),
    };

    const outbox = new OutboxService(repo as any, rabbit as any);
    await outbox.enqueue({
      eventType: EVENT_CATALOG.EV_06.eventType,
      routingKey: EVENT_CATALOG.EV_06.routingKey,
      producer: 'dang-ky-service',
      data: { maDangKy: 1 },
    });

    expect(saved).toHaveLength(1);
    expect(saved[0].status).toBe('PENDING');

    const count = await outbox.flushPending();
    expect(count).toBe(1);
    expect(rabbit.publish).toHaveBeenCalledTimes(1);
    expect(saved[0].status).toBe('SENT');
  });

  it('IdempotentConsumerService skips duplicate eventIds', async () => {
    const seen = new Set<string>();
    const repo = {
      findOne: jest.fn(async ({ where: { eventId } }) =>
        seen.has(eventId) ? { eventId } : null,
      ),
      insert: jest.fn(async ({ eventId }) => {
        seen.add(eventId);
      }),
    };
    const consumer = new IdempotentConsumerService(repo as any);
    const handler = jest.fn().mockResolvedValue(undefined);

    const envelope = buildEventEnvelope({
      eventId: 'evt-1',
      eventType: 'DangKyDuocTao',
      producer: 'dang-ky-service',
      data: {},
    });

    expect(await consumer.handleOnce(envelope, handler)).toBe(true);
    expect(await consumer.handleOnce(envelope, handler)).toBe(false);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
