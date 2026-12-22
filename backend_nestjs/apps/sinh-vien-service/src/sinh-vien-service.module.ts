import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule, HealthModule } from '@app/common';
import { AcademicEventsModule } from './academic-events.module';
import { SinhVienModule } from './sinh-vien.module';
import { NganhModule } from './nganh.module';
import { GiangVienModule } from './giang-vien.module';
import { KhoaModule } from './khoa.module';
import { LopModule } from './lop.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['apps/sinh-vien-service/.env', '.env'],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        host: config.get('DB_HOST'),
        port: Number(config.get('DB_PORT')),
        username: config.get('DB_USER'),
        password: config.get('DB_PASS'),
        database: config.get('DB_NAME'),
        autoLoadEntities: true,
        synchronize: false,
      }),
    }),
    SinhVienModule,
    NganhModule,
    GiangVienModule,
    KhoaModule,
    LopModule,
    AcademicEventsModule,
    CommonModule,
    HealthModule.forRoot({ service: 'academic-service' }),
  ],
})
export class SinhVienServiceModule {}
