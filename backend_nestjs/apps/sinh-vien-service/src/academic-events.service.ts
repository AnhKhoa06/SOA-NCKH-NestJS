import { Injectable, Logger, Optional } from '@nestjs/common';
import type { CurrentUserPayload } from '@app/common';
import {
  buildEventEnvelope,
  EVENT_CATALOG,
  OutboxService,
  RabbitMqService,
} from '@app/events';
import type { SinhVien } from './sinh-vien.entity';

export interface AuditEventInput {
  user?: CurrentUserPayload | null;
  nguoiThucHien?: string | null;
  vaiTro?: string | null;
  hanhDong: string;
  doiTuong: string;
  ketQua?: 'THANH_CONG' | 'THAT_BAI';
  diaChiIp?: string | null;
  correlationId?: string | null;
}

@Injectable()
export class AcademicEventsService {
  private readonly logger = new Logger(AcademicEventsService.name);

  constructor(
    @Optional() private readonly outbox?: OutboxService,
    @Optional() private readonly rabbit?: RabbitMqService,
  ) {}

  private async dispatch(
    eventType: string,
    routingKey: string,
    data: Record<string, unknown>,
    correlationId?: string | null,
  ): Promise<void> {
    try {
      if (this.outbox) {
        await this.outbox.enqueueAndFlush({
          eventType,
          routingKey,
          producer: 'academic-service',
          data,
          correlationId: correlationId ?? null,
        });
        return;
      }
      if (this.rabbit) {
        const envelope = buildEventEnvelope({
          eventType,
          producer: 'academic-service',
          data,
          correlationId: correlationId ?? null,
        });
        await this.rabbit.publish(routingKey, envelope);
      }
    } catch (err) {
      this.logger.warn(
        `Không thể phát sự kiện ${eventType}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** EV-01 (SinhVienThayDoi): đồng bộ bản sao sinh viên sang Report Service */
  async emitSinhVienThayDoi(
    sv: Pick<SinhVien, 'maSV' | 'hoTen' | 'lop' | 'maNganh' | 'gpa' | 'trangThai'>,
    correlationId?: string | null,
  ): Promise<void> {
    await this.dispatch(
      EVENT_CATALOG.EV_01.eventType,
      EVENT_CATALOG.EV_01.routingKey,
      {
        maSV: sv.maSV,
        hoTen: sv.hoTen,
        lop: sv.lop ?? null,
        maNganh: sv.maNganh ?? null,
        gpa:
          sv.gpa !== null && sv.gpa !== undefined && Number.isFinite(Number(sv.gpa))
            ? Number(sv.gpa)
            : null,
        trangThai: sv.trangThai || 'HOAT_DONG',
      },
      correlationId,
    );
  }

  /** EV-11 (ThaoTacQuanTrong): ghi nhật ký hoạt động sang Notification Service */
  async emitThaoTacQuanTrong(input: AuditEventInput): Promise<void> {
    const actor =
      input.nguoiThucHien ??
      input.user?.maDinhDanh ??
      input.user?.username ??
      'SYSTEM';
    const role = input.vaiTro ?? input.user?.role ?? null;

    await this.dispatch(
      EVENT_CATALOG.EV_11.eventType,
      EVENT_CATALOG.EV_11.routingKey,
      {
        nguoiThucHien: actor,
        vaiTro: role,
        hanhDong: input.hanhDong,
        doiTuong: input.doiTuong,
        ketQua: input.ketQua ?? 'THANH_CONG',
        diaChiIp: input.diaChiIp ?? null,
      },
      input.correlationId,
    );
  }
}
