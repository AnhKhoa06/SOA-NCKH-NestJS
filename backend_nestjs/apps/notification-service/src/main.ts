import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { setupSwagger } from '@app/common';
import { NotificationServiceModule } from './notification-service.module';

async function bootstrap() {
  const app = await NestFactory.create(NotificationServiceModule);
  app.enableCors();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  setupSwagger(app, {
    title: 'SOA-NCKH — Notification Service',
    description: 'Dịch vụ thông báo, nhật ký hoạt động và nhắc hạn tự động (FR-15, FR-23, FR-30).',
  });
  const port = process.env.PORT ?? 3005;
  await app.listen(port);
  console.log(`Notification service đang chạy ở cổng ${port} (Swagger: /api-docs)`);
}
bootstrap();
