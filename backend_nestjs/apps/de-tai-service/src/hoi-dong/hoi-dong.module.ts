import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ResilientHttpClient } from '@app/common';
import { EventsModule } from '@app/events';
import { DeTai } from '../de-tai.entity';
import { DotDeTai } from '../dot-de-tai.entity';
import { DeTaiModule } from '../de-tai.module';
import { DiemNghiemThu } from './diem-nghiem-thu.entity';
import { HoiDongController } from './hoi-dong.controller';
import { HoiDong } from './hoi-dong.entity';
import { HoiDongService } from './hoi-dong.service';
import { ThanhVienHoiDong } from './thanh-vien-hoi-dong.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      HoiDong,
      ThanhVienHoiDong,
      DiemNghiemThu,
      DeTai,
      DotDeTai,
    ]),
    DeTaiModule,
    EventsModule.forRoot(),
  ],
  controllers: [HoiDongController],
  providers: [HoiDongService, ResilientHttpClient],
})
export class HoiDongModule {}
