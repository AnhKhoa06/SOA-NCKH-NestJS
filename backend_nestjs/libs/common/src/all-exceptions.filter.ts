import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

const STATUS_CODE_MAP: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'DU_LIEU_KHONG_HOP_LE',
  [HttpStatus.UNAUTHORIZED]: 'CHUA_XAC_THUC',
  [HttpStatus.FORBIDDEN]: 'KHONG_CO_QUYEN',
  [HttpStatus.NOT_FOUND]: 'KHONG_TIM_THAY',
  [HttpStatus.CONFLICT]: 'XUNG_DOT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'TEP_QUA_LON',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'KHONG_DAT_DIEU_KIEN',
  [HttpStatus.TOO_MANY_REQUESTS]: 'QUA_NHIEU_YEU_CAU',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'DICH_VU_KHONG_PHAN_HOI',
};

/**
 * Unified HTTP exception filter formatting all errors according to SRS 7.5.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let code = STATUS_CODE_MAP[statusCode] ?? 'LOI_HE_THONG';
    let message = 'Lỗi hệ thống nội bộ';
    let details: unknown = null;

    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const obj = body as Record<string, unknown>;
        if (typeof obj.code === 'string' && obj.code.length > 0) {
          code = obj.code;
        }
        if (Array.isArray(obj.message)) {
          message = 'Dữ liệu đầu vào không hợp lệ';
          details = obj.message;
        } else {
          message =
            typeof obj.message === 'string' && obj.message.length > 0
              ? obj.message
              : exception.message;
          details = obj.details ?? null;
        }
      } else {
        message = exception.message;
      }
    } else {
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(`Unhandled exception on ${request.method} ${request.url}`, stack);
    }

    const rawCorrelation = request.headers['x-correlation-id'];
    const correlationId = Array.isArray(rawCorrelation)
      ? rawCorrelation[0] ?? null
      : rawCorrelation ?? null;

    response.status(statusCode).json({
      statusCode,
      code,
      message,
      details,
      path: request.originalUrl || request.url,
      timestamp: new Date().toISOString(),
      correlationId,
    });
  }
}
