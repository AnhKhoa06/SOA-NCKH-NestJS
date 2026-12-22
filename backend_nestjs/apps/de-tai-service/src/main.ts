import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { setupSwagger } from '@app/common';
import { DeTaiServiceModule } from './de-tai-service.module';

async function bootstrap() {
  const app = await NestFactory.create(DeTaiServiceModule);
  app.enableCors();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  setupSwagger(app, {
    title: 'SOA-NCKH — Topic Service',
    description: 'Dịch vụ quản lý Đề tài, Đợt đề tài, Hồ sơ, Hội đồng nghiệm thu và Chấm điểm (FR-06 → FR-09, FR-25 → FR-29).',
  });
  const port = process.env.PORT ?? 3002;
  await app.listen(port);
  console.log(`DeTai service đang chạy ở cổng ${port} (Swagger: /api-docs)`);
}
bootstrap();
