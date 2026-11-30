import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DeTaiController } from './de-tai.controller';
import { DeTaiService } from './de-tai.service';
import { DotDeTaiController } from './dot-de-tai.controller';
import { DotDeTaiService } from './dot-de-tai.service';
import { DeTai } from './de-tai.entity';
import { DotDeTai } from './dot-de-tai.entity';
import { HoSoDeTai } from './ho-so-de-tai.entity';

@Module({
  controllers: [DeTaiController, DotDeTaiController],
  providers: [DeTaiService, DotDeTaiService],
  imports: [TypeOrmModule.forFeature([DeTai, DotDeTai, HoSoDeTai])],
  exports: [DeTaiService, DotDeTaiService],
})
export class DeTaiModule {}
