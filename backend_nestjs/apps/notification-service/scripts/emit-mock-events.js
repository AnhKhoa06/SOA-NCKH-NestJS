/**
 * Script phát sự kiện giả cho Notification Service (A2).
 * Chạy: node apps/notification-service/scripts/emit-mock-events.js
 */
const { randomUUID } = require('crypto');

const BASE_URL = process.env.NOTIFICATION_URL || 'http://localhost:3005';

const sampleEvents = [
  {
    eventType: 'DangKyDuocTao',
    producer: 'dang-ky-service',
    data: { maDangKy: 1, maSV: 'SV001', maGV: 'GV001', maDeTai: 10, tenDeTai: 'Hệ thống AI' },
  },
  {
    eventType: 'DangKyDuocDuyet',
    producer: 'dang-ky-service',
    data: { maDangKy: 1, maSV: 'SV001', maDeTai: 10, tenDeTai: 'Hệ thống AI' },
  },
  {
    eventType: 'DeTaiDuocDeXuat',
    producer: 'de-tai-service',
    data: { maDeTai: 11, maGV: 'GV001', tenDeTai: 'Nghiên cứu Blockchain' },
  },
  {
    eventType: 'DeTaiDuocDuyet',
    producer: 'de-tai-service',
    data: { maDeTai: 11, maGV: 'GV001', tenDeTai: 'Nghiên cứu Blockchain' },
  },
  {
    eventType: 'KetQuaKiemTraTrung',
    producer: 'ai-service',
    data: { maDeTai: 11, mucTrung: 'CAO', tiLeTrung: 85 },
  },
  {
    eventType: 'HoiDongDuocLap',
    producer: 'de-tai-service',
    data: {
      maHoiDong: 'HD01',
      maDeTai: 10,
      maGV: 'GV001',
      thanhVien: ['GV002', 'GV003'],
      ngayHop: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    },
  },
  {
    eventType: 'DotDeTaiThayDoi',
    producer: 'de-tai-service',
    data: {
      maDot: 'DOT_2026_1',
      hanNopBaoCao: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      nguoiNhan: ['GV001', 'SV001'],
    },
  },
  {
    eventType: 'HoSoDuocNop',
    producer: 'de-tai-service',
    data: { maDeTai: 10, maGV: 'GV001' },
  },
  {
    eventType: 'ThaoTacQuanTrong',
    producer: 'auth-service',
    data: {
      nguoiThucHien: 'admin',
      vaiTro: 'QTV',
      hanhDong: 'DANG_NHAP',
      doiTuong: 'TaiKhoan:admin',
      ketQua: 'THANH_CONG',
      diaChiIp: '127.0.0.1',
    },
  },
];

async function main() {
  for (const item of sampleEvents) {
    const payload = {
      eventId: randomUUID(),
      eventType: item.eventType,
      version: 1,
      occurredAt: new Date().toISOString(),
      producer: item.producer,
      correlationId: randomUUID(),
      data: item.data,
    };

    const res = await fetch(`${BASE_URL}/events/internal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    console.log(item.eventType, '->', res.status, body);
  }
}

main().catch((err) => {
  console.error('Lỗi phát sự kiện giả:', err);
  process.exit(1);
});
