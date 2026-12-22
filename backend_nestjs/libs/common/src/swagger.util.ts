import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export interface SwaggerSetupOptions {
  title: string;
  description: string;
  version?: string;
  path?: string;
}

export function setupSwagger(
  app: INestApplication,
  options: SwaggerSetupOptions,
) {
  const docPath = options.path ?? 'api-docs';
  const config = new DocumentBuilder()
    .setTitle(options.title)
    .setDescription(options.description)
    .setVersion(options.version ?? '1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Nhập access_token lấy từ POST /auth/login',
      },
      'JWT-auth',
    )
    .addSecurityRequirements('JWT-auth')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(docPath, app, document, {
    jsonDocumentUrl: `${docPath}-json`,
    customSiteTitle: `${options.title} — API Docs`,
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
  return document;
}
