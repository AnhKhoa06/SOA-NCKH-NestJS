import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { setupSwagger } from '@app/common';
import { ReportServiceModule } from './report-service.module';

async function bootstrap() {
  const app = await NestFactory.create(ReportServiceModule);
  app.enableCors();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  setupSwagger(app, {
    title: 'SOA-NCKH — Report Service',
    description: 'Dịch vụ thống kê tổng quan, báo cáo đề tài/sinh viên, xuất tệp và quy đổi giờ NCKH (FR-16 → FR-19, FR-31).',
  });
  const port = process.env.PORT ?? 3006;
  await app.listen(port);
  console.log(`Report service đang chạy ở cổng ${port} (Swagger: /api-docs)`);
}
bootstrap();
