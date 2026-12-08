import { Body, Controller, Post } from '@nestjs/common';
import { EventHandlerService } from './event-handler.service';
import type { DomainEvent } from './event-handler.service';

@Controller('events')
export class EventHandlerController {
  constructor(private readonly eventHandler: EventHandlerService) {}

  /**
   * Endpoint nội bộ nhận sự kiện giả lập (hoặc khi chưa nối RabbitMQ libs/events).
   */
  @Post('internal')
  receiveInternalEvent(@Body() event: DomainEvent) {
    return this.eventHandler.handleEvent(event);
  }
}
