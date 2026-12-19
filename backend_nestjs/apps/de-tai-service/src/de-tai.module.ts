import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsModule } from '@app/events';
import { DeTaiController } from './de-tai.controller';
import { DeTaiService } from './de-tai.service';
import { DotDeTaiController } from './dot-de-tai.controller';
import { DotDeTaiService } from './dot-de-tai.service';
import { HoSoDeTaiController } from './ho-so-de-tai.controller';
import { HoSoDeTaiService } from './ho-so-de-tai.service';
import { DeTai } from './de-tai.entity';
import { DotDeTai } from './dot-de-tai.entity';
import { HoSoDeTai } from './ho-so-de-tai.entity';

@Module({
  controllers: [DeTaiController, DotDeTaiController, HoSoDeTaiController],
  providers: [DeTaiService, DotDeTaiService, HoSoDeTaiService],
  imports: [
    TypeOrmModule.forFeature([DeTai, DotDeTai, HoSoDeTai]),
    EventsModule.forRoot(),
  ],
  exports: [DeTaiService, DotDeTaiService, HoSoDeTaiService],
})
export class DeTaiModule {}
