import { EventHandlerService } from './event-handler.service';

describe('EventHandlerService (B1, B3, D1)', () => {
  let service: EventHandlerService;
  let suKienRepo: { findOne: jest.Mock; insert: jest.Mock };
  let thongBaoRepo: { insert: jest.Mock };
  let nhatKyRepo: { insert: jest.Mock };
  let emailService: { sendMail: jest.Mock };
  let lichNhacService: {
    taoLichNhac: jest.Mock;
    huyLichNhac: jest.Mock;
    capNhatLichNhac: jest.Mock;
  };

  beforeEach(() => {
    suKienRepo = { findOne: jest.fn().mockResolvedValue(null), insert: jest.fn().mockResolvedValue({}) };
    thongBaoRepo = { insert: jest.fn().mockResolvedValue({}) };
    nhatKyRepo = { insert: jest.fn().mockResolvedValue({}) };
    emailService = { sendMail: jest.fn().mockResolvedValue(true) };
    lichNhacService = {
      taoLichNhac: jest.fn().mockResolvedValue(undefined),
      huyLichNhac: jest.fn().mockResolvedValue(undefined),
      capNhatLichNhac: jest.fn().mockResolvedValue(undefined),
    };

    service = new EventHandlerService(
      suKienRepo as any,
      thongBaoRepo as any,
      nhatKyRepo as any,
      emailService as any,
      lichNhacService as any,
    );
  });

  it('idempotent: bỏ qua sự kiện đã xử lý theo eventId', async () => {
    suKienRepo.findOne.mockResolvedValueOnce({ eventId: 'ev-1' });
    const res = await service.handleEvent({
      eventId: 'ev-1',
      eventType: 'DangKyDuocTao',
      data: { maGV: 'GV001', maSV: 'SV001' },
    });
    expect(res).toEqual({ status: 'duplicate', eventId: 'ev-1' });
    expect(thongBaoRepo.insert).not.toHaveBeenCalled();
  });

  it('tạo thông báo cho GV khi DangKyDuocTao và gửi email nếu có', async () => {
    const res = await service.handleEvent({
      eventId: 'ev-2',
      eventType: 'DangKyDuocTao',
      data: { maGV: 'GV001', maSV: 'SV001', tenDeTai: 'AI', emailGV: 'gv@test.com' },
    });
    expect(res.status).toBe('processed');
    expect(thongBaoRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ maNguoiNhan: 'GV001', loai: 'DangKyDuocTao', maSuKien: 'ev-2' }),
    );
    expect(emailService.sendMail).toHaveBeenCalledWith(
      'gv@test.com',
      expect.any(String),
      expect.any(String),
    );
  });

  it('tạo thông báo cho QTV khi KetQuaKiemTraTrung mức CAO', async () => {
    await service.handleEvent({
      eventId: 'ev-3',
      eventType: 'KetQuaKiemTraTrung',
      data: { maDeTai: 10, mucTrung: 'CAO', tiLeTrung: 80 },
    });
    expect(thongBaoRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ vaiTroNhan: 'QTV', loai: 'KetQuaKiemTraTrung' }),
    );
  });

  it('HoiDongDuocLap tạo thông báo và tạo lịch nhắc họp (EV-15)', async () => {
    await service.handleEvent({
      eventId: 'ev-4',
      eventType: 'HoiDongDuocLap',
      data: {
        maHoiDong: 'HD01',
        maDeTai: 10,
        maGV: 'GV001',
        thanhVien: ['GV002', 'GV003'],
        ngayHop: '2026-12-20T08:00:00Z',
      },
    });
    expect(thongBaoRepo.insert).toHaveBeenCalledTimes(3);
    expect(lichNhacService.taoLichNhac).toHaveBeenCalledWith(
      ['GV002', 'GV003', 'GV001'],
      'HOI_DONG',
      'HD01',
      expect.any(Date),
    );
  });

  it('HoSoDuocNop hủy lịch nhắc nộp báo cáo (EV-17)', async () => {
    await service.handleEvent({
      eventId: 'ev-5',
      eventType: 'HoSoDuocNop',
      data: { maDeTai: 10, maGV: 'GV001' },
    });
    expect(lichNhacService.huyLichNhac).toHaveBeenCalledWith('NOP_BAO_CAO', '10');
  });

  it('ThaoTacQuanTrong ghi NhatKy (EV-11)', async () => {
    await service.handleEvent({
      eventId: 'ev-6',
      eventType: 'ThaoTacQuanTrong',
      data: { nguoiThucHien: 'admin', vaiTro: 'QTV', hanhDong: 'DANG_NHAP' },
    });
    expect(nhatKyRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ hanhDong: 'DANG_NHAP', maSuKien: 'ev-6' }),
    );
  });
});
