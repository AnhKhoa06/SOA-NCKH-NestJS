import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CommonModule, HealthModule } from '@app/common';
import { EventsModule } from '@app/events';
import { ThongBao } from './thong-bao/thong-bao.entity';
import { ThongBaoController } from './thong-bao/thong-bao.controller';
import { ThongBaoService } from './thong-bao/thong-bao.service';
import { NhatKy } from './nhat-ky/nhat-ky.entity';
import { NhatKyController } from './nhat-ky/nhat-ky.controller';
import { NhatKyService } from './nhat-ky/nhat-ky.service';
import { LichNhac } from './lich-nhac/lich-nhac.entity';
import { LichNhacService } from './lich-nhac/lich-nhac.service';
import { SuKienDaXuLy } from './su-kien/su-kien-da-xu-ly.entity';
import { EventHandlerService } from './su-kien/event-handler.service';
import { EventHandlerController } from './su-kien/event-handler.controller';
import { NotificationEventsConsumer } from './su-kien/notification-events.consumer';
import { EmailService } from './email/email.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['apps/notification-service/.env', '.env'],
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
    TypeOrmModule.forFeature([ThongBao, NhatKy, LichNhac, SuKienDaXuLy]),
    CommonModule,
    EventsModule.forRoot(),
    HealthModule.forRoot({ service: 'notification-service' }),
  ],
  controllers: [ThongBaoController, NhatKyController, EventHandlerController],
  providers: [
    ThongBaoService,
    NhatKyService,
    LichNhacService,
    EventHandlerService,
    NotificationEventsConsumer,
    EmailService,
  ],
})
export class NotificationServiceModule {}