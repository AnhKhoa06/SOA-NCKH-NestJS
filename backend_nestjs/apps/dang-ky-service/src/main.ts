import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { setupSwagger } from '@app/common';
import { DangKyServiceModule } from './dang-ky-service.module';

async function bootstrap() {
  const app = await NestFactory.create(DangKyServiceModule);
  app.enableCors();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  setupSwagger(app, {
    title: 'SOA-NCKH — Registration Service',
    description: 'Dịch vụ đăng ký đề tài, kiểm tra điều kiện, duyệt/từ chối và khóa chỉ tiêu (FR-10 → FR-14).',
  });
  const port = process.env.PORT ?? 3003;
  await app.listen(port);
  console.log(`DangKy service đang chạy ở cổng ${port} (Swagger: /api-docs)`);
}
bootstrap();
