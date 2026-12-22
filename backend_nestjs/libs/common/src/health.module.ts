import {
  Controller,
  DynamicModule,
  Get,
  Inject,
  Module,
  Optional,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { Public } from './jwt-auth.guard';

export const HEALTH_OPTIONS = 'SOA_HEALTH_OPTIONS';

export interface HealthModuleOptions {
  service: string;
}

@ApiTags('Health')
@Controller()
export class HealthController {
  constructor(
    @Optional()
    @Inject(HEALTH_OPTIONS)
    private readonly options?: HealthModuleOptions,
    @Optional()
    @InjectDataSource()
    private readonly dataSource?: DataSource,
    @Optional()
    private readonly config?: ConfigService,
  ) {}

  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Kiểm tra tình trạng dịch vụ và kết nối CSDL' })
  async check(@Res() res: Response) {
    const service = this.options?.service ?? 'unknown-service';
    const port = Number(this.config?.get('PORT') ?? process.env.PORT ?? 0) || undefined;
    let dbStatus: 'up' | 'down' | 'skipped' = 'skipped';
    let dbLatencyMs: number | undefined;
    let dbError: string | undefined;

    if (this.dataSource) {
      const started = Date.now();
      try {
        await this.dataSource.query('SELECT 1');
        dbStatus = 'up';
        dbLatencyMs = Date.now() - started;
      } catch (err: any) {
        dbStatus = 'down';
        dbLatencyMs = Date.now() - started;
        dbError = err?.message ? String(err.message) : 'Database unreachable';
      }
    }

    const ok = dbStatus !== 'down';
    const payload = {
      status: ok ? 'ok' : 'degraded',
      service,
      ...(port ? { port } : {}),
      uptimeSec: Math.floor(process.uptime()),
      database: {
        status: dbStatus,
        ...(dbLatencyMs !== undefined ? { latencyMs: dbLatencyMs } : {}),
        ...(dbError ? { error: dbError } : {}),
      },
      timestamp: new Date().toISOString(),
    };

    return res.status(ok ? 200 : 503).json(payload);
  }
}

@Module({})
export class HealthModule {
  static forRoot(options: HealthModuleOptions): DynamicModule {
    return {
      module: HealthModule,
      controllers: [HealthController],
      providers: [{ provide: HEALTH_OPTIONS, useValue: options }],
    };
  }
}
