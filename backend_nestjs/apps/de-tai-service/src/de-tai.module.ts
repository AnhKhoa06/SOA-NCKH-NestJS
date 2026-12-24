import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsModule, ProcessedEvent } from '@app/events';
import { DeTaiController } from './de-tai.controller';
import { DeTaiService } from './de-tai.service';
import { DotDeTaiController } from './dot-de-tai.controller';
import { DotDeTaiService } from './dot-de-tai.service';
import { HoSoDeTaiController } from './ho-so-de-tai.controller';
import { HoSoDeTaiService } from './ho-so-de-tai.service';
import { DangKyBanSao } from './dang-ky-ban-sao.entity';
import { DeTaiEventsService } from './de-tai-events.service';
import { DeTai } from './de-tai.entity';
import { DotDeTai } from './dot-de-tai.entity';
import { HoSoDeTai } from './ho-so-de-tai.entity';
import { KinhPhiDeTai } from './kinh-phi/kinh-phi-de-tai.entity';
import { MucChiKinhPhi } from './kinh-phi/muc-chi-kinh-phi.entity';
import { KinhPhiController } from './kinh-phi/kinh-phi.controller';
import { KinhPhiService } from './kinh-phi/kinh-phi.service';

@Module({
  controllers: [
    KinhPhiController,
    DeTaiController,
    DotDeTaiController,
    HoSoDeTaiController,
  ],
  providers: [
    DeTaiService,
    DotDeTaiService,
    HoSoDeTaiService,
    DeTaiEventsService,
    KinhPhiService,
  ],
  imports: [
    TypeOrmModule.forFeature([
      DeTai,
      DotDeTai,
      HoSoDeTai,
      DangKyBanSao,
      ProcessedEvent,
      KinhPhiDeTai,
      MucChiKinhPhi,
    ]),
    EventsModule.forRoot(),
  ],
  exports: [DeTaiService, DotDeTaiService, HoSoDeTaiService, KinhPhiService],
})
export class DeTaiModule {}
