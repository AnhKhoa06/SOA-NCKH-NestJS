import { Global, Module } from '@nestjs/common';
import { EventsModule } from '@app/events';
import { AcademicEventsService } from './academic-events.service';

@Global()
@Module({
  imports: [EventsModule.forRoot({ enableOutbox: true })],
  providers: [AcademicEventsService],
  exports: [AcademicEventsService],
})
export class AcademicEventsModule {}
