import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventEnvelope } from './event-envelope';
import { ProcessedEvent } from './processed-event.entity';

/**
 * Guarantees idempotent event handling by recording processed eventIds
 * with a primary-key / unique constraint.
 */
@Injectable()
export class IdempotentConsumerService {
  constructor(
    @InjectRepository(ProcessedEvent)
    private readonly processedRepo: Repository<ProcessedEvent>,
  ) {}

  async handleOnce(
    envelope: EventEnvelope,
    handler: (envelope: EventEnvelope) => Promise<void>,
  ): Promise<boolean> {
    const existing = await this.processedRepo.findOne({
      where: { eventId: envelope.eventId },
    });
    if (existing) {
      return false;
    }

    await handler(envelope);

    try {
      await this.processedRepo.insert({
        eventId: envelope.eventId,
        eventType: envelope.eventType,
      });
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'ER_DUP_ENTRY') {
        return false;
      }
      throw err;
    }
    return true;
  }
}
