import { DynamicModule, Module, Provider } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdempotentConsumerService } from './idempotent-consumer.service';
import { OutboxEvent } from './outbox-event.entity';
import { OutboxService } from './outbox.service';
import { ProcessedEvent } from './processed-event.entity';
import { RabbitMqService } from './rabbitmq.service';

export interface EventsModuleOptions {
  enableOutbox?: boolean;
  enableConsumer?: boolean;
}

@Module({})
export class EventsModule {
  static forRoot(options: EventsModuleOptions = {}): DynamicModule {
    const imports: DynamicModule['imports'] = [ConfigModule];
    const providers: Provider[] = [RabbitMqService];
    const exports: DynamicModule['exports'] = [RabbitMqService];
    const entities = [];

    if (options.enableOutbox) {
      entities.push(OutboxEvent);
      providers.push(OutboxService);
      exports.push(OutboxService);
    }

    if (options.enableConsumer) {
      entities.push(ProcessedEvent);
      providers.push(IdempotentConsumerService);
      exports.push(IdempotentConsumerService);
    }

    if (entities.length > 0) {
      imports.push(TypeOrmModule.forFeature(entities));
    }

    return {
      module: EventsModule,
      imports,
      providers,
      exports,
    };
  }
}
