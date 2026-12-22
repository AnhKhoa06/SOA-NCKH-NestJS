import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { setupSwagger } from '@app/common';
import { AuthServiceModule } from './auth-service.module';

async function bootstrap() {
  const app = await NestFactory.create(AuthServiceModule);
  app.enableCors();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  setupSwagger(app, {
    title: 'SOA-NCKH — Auth Service',
    description: 'Dịch vụ xác thực JWT, làm mới phiên và quản lý tài khoản (FR-20, FR-22).',
  });
  const port = process.env.PORT ?? 3004;
  await app.listen(port);
  console.log(`Auth service đang chạy ở cổng ${port} (Swagger: /api-docs)`);
}
bootstrap();
