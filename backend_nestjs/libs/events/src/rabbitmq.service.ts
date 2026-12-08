import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqp from 'amqplib';
import { EVENT_DLX, EVENT_EXCHANGE, EventEnvelope } from './event-envelope';

export interface ConsumeOptions {
  maxRetries?: number;
  prefetch?: number;
}

/**
 * Shared RabbitMQ connection, topic publisher, and dead-letter-aware consumer.
 */
@Injectable()
export class RabbitMqService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitMqService.name);
  private connection: amqp.ChannelModel | null = null;
  private channel: amqp.ConfirmChannel | null = null;
  private connecting: Promise<amqp.ConfirmChannel | null> | null = null;
  private closing = false;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get<string>('RABBITMQ_URL')) {
      await this.ensureChannel();
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.closing = true;
    try {
      await this.channel?.close();
    } catch {
      // ignore close errors
    }
    try {
      await this.connection?.close();
    } catch {
      // ignore close errors
    }
    this.channel = null;
    this.connection = null;
  }

  async ensureChannel(): Promise<amqp.ConfirmChannel | null> {
    if (this.closing) return null;
    if (this.channel) return this.channel;
    if (this.connecting) return this.connecting;

    this.connecting = (async () => {
      const url = this.config.get<string>('RABBITMQ_URL') ?? 'amqp://guest:guest@localhost:5672';
      try {
        const conn = await amqp.connect(url);
        conn.on('error', (err) => {
          this.logger.warn(`RabbitMQ connection error: ${err.message}`);
        });
        conn.on('close', () => {
          this.channel = null;
          this.connection = null;
          if (!this.closing) {
            this.logger.warn('RabbitMQ connection closed');
          }
        });

        const ch = await conn.createConfirmChannel();
        await ch.assertExchange(EVENT_EXCHANGE, 'topic', { durable: true });
        await ch.assertExchange(EVENT_DLX, 'direct', { durable: true });

        this.connection = conn;
        this.channel = ch;
        this.logger.log(`Connected to RabbitMQ (${EVENT_EXCHANGE})`);
        return ch;
      } catch (err) {
        this.logger.warn(
          `RabbitMQ unavailable (${url}): ${err instanceof Error ? err.message : String(err)}`,
        );
        return null;
      } finally {
        this.connecting = null;
      }
    })();

    return this.connecting;
  }

  async publish(routingKey: string, envelope: EventEnvelope): Promise<boolean> {
    const ch = await this.ensureChannel();
    if (!ch) return false;

    const payload = Buffer.from(JSON.stringify(envelope), 'utf8');
    return new Promise<boolean>((resolve) => {
      ch.publish(
        EVENT_EXCHANGE,
        routingKey,
        payload,
        {
          persistent: true,
          contentType: 'application/json',
          messageId: envelope.eventId,
          type: envelope.eventType,
        },
        (err) => {
          if (err) {
            this.logger.warn(`Publish ${routingKey} failed: ${err.message}`);
            resolve(false);
          } else {
            resolve(true);
          }
        },
      );
    });
  }

  async consume(
    queueName: string,
    routingKeys: string[],
    handler: (envelope: EventEnvelope, msg: amqp.ConsumeMessage) => Promise<void>,
    options: ConsumeOptions = {},
  ): Promise<boolean> {
    const ch = await this.ensureChannel();
    if (!ch) return false;

    const maxRetries = options.maxRetries ?? 3;
    const dlqName = `${queueName}.dlq`;

    await ch.assertQueue(dlqName, { durable: true });
    await ch.bindQueue(dlqName, EVENT_DLX, queueName);

    await ch.assertQueue(queueName, {
      durable: true,
      deadLetterExchange: EVENT_DLX,
      deadLetterRoutingKey: queueName,
    });

    for (const key of routingKeys) {
      await ch.bindQueue(queueName, EVENT_EXCHANGE, key);
    }

    await ch.prefetch(options.prefetch ?? 10);

    await ch.consume(queueName, async (msg) => {
      if (!msg) return;
      let envelope: EventEnvelope;
      try {
        envelope = JSON.parse(msg.content.toString('utf8')) as EventEnvelope;
      } catch (parseErr) {
        this.logger.error(`Invalid JSON on ${queueName}, sending to DLQ`, String(parseErr));
        ch.nack(msg, false, false);
        return;
      }

      try {
        await handler(envelope, msg);
        ch.ack(msg);
      } catch (err) {
        const headers = (msg.properties.headers ?? {}) as Record<string, unknown>;
        const retryCount = Number(headers['x-retry-count'] ?? 0);
        if (retryCount < maxRetries) {
          this.logger.warn(
            `Error processing ${envelope.eventType} (${envelope.eventId}) on ${queueName}, retry ${retryCount + 1}/${maxRetries}`,
          );
          ch.publish(EVENT_EXCHANGE, msg.fields.routingKey, msg.content, {
            ...msg.properties,
            persistent: true,
            headers: { ...headers, 'x-retry-count': retryCount + 1 },
          });
          ch.ack(msg);
        } else {
          this.logger.error(
            `Event ${envelope.eventType} (${envelope.eventId}) exceeded ${maxRetries} retries, routing to ${dlqName}`,
            err instanceof Error ? err.stack : String(err),
          );
          ch.nack(msg, false, false);
        }
      }
    });

    return true;
  }
}
