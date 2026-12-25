import { randomUUID } from 'crypto';

export const EVENT_EXCHANGE = 'datn.events';
export const EVENT_DLX = 'datn.events.dlx';

export const QUEUES = {
  NOTIFICATION: 'q.notification',
  REPORT: 'q.report',
  TOPIC: 'q.topic',
  AI: 'q.ai',
} as const;

export const EVENT_CATALOG = {
  EV_01: { eventType: 'SinhVienThayDoi', routingKey: 'sinhvien.changed' },
  EV_02: { eventType: 'DeTaiDuocDeXuat', routingKey: 'detai.proposed' },
  EV_03: { eventType: 'DeTaiDuocDuyet', routingKey: 'detai.approved' },
  EV_04: { eventType: 'DeTaiBiTuChoi', routingKey: 'detai.rejected' },
  EV_05: { eventType: 'DeTaiCapNhat', routingKey: 'detai.updated' },
  EV_06: { eventType: 'DangKyDuocTao', routingKey: 'dangky.created' },
  EV_07: { eventType: 'DangKyDuocDuyet', routingKey: 'dangky.approved' },
  EV_08: { eventType: 'DangKyBiTuChoi', routingKey: 'dangky.rejected' },
  EV_09: { eventType: 'DangKyDaHuy', routingKey: 'dangky.cancelled' },
  EV_10: { eventType: 'TrangThaiTaiKhoanThayDoi', routingKey: 'taikhoan.status' },
  EV_11: { eventType: 'ThaoTacQuanTrong', routingKey: 'audit.action' },
  EV_12: { eventType: 'DeTaiCanKiemTraTrung', routingKey: 'detai.check_requested' },
  EV_13: { eventType: 'KetQuaKiemTraTrung', routingKey: 'detai.check_result' },
  EV_14: { eventType: 'DotDeTaiThayDoi', routingKey: 'dot.changed' },
  EV_15: { eventType: 'HoiDongDuocLap', routingKey: 'hoidong.formed' },
  EV_16: { eventType: 'KetQuaNghiemThu', routingKey: 'nghiemthu.result' },
  EV_17: { eventType: 'HoSoDuocNop', routingKey: 'hoso.submitted' },
  EV_18: { eventType: 'KinhPhiCapNhat', routingKey: 'kinhphi.updated' },
} as const;

export interface EventEnvelope<T = Record<string, unknown>> {
  eventId: string;
  eventType: string;
  version: number;
  occurredAt: string;
  producer: string;
  correlationId: string | null;
  data: T;
}

export function buildEventEnvelope<T = Record<string, unknown>>(params: {
  eventId?: string;
  eventType: string;
  producer: string;
  data: T;
  correlationId?: string | null;
  version?: number;
}): EventEnvelope<T> {
  return {
    eventId: params.eventId ?? randomUUID(),
    eventType: params.eventType,
    version: params.version ?? 1,
    occurredAt: new Date().toISOString(),
    producer: params.producer,
    correlationId: params.correlationId ?? null,
    data: params.data,
  };
}
