import type { CurrentUserPayload } from '@app/common';
import { EVENT_CATALOG } from '@app/events';
import { AcademicEventsService } from './academic-events.service';
import { SinhVienService } from './sinh-vien.service';

describe('Academic Service Events (A8: EV-01 & EV-11)', () => {
  const qtvUser: CurrentUserPayload = {
    sub: '1',
    username: 'admin',
    role: 'QTV',
  };

  describe('AcademicEventsService', () => {
    it('phát EV-01 (SinhVienThayDoi) đúng khóa định tuyến và payload qua OutboxService', async () => {
      const outbox = { enqueueAndFlush: jest.fn().mockResolvedValue(undefined) };
      const svc = new AcademicEventsService(outbox as any, undefined);

      await svc.emitSinhVienThayDoi(
        {
          maSV: 'SV001',
          hoTen: 'Nguyễn Văn A',
          lop: 'K46D',
          maNganh: 'KTPM',
          gpa: 3.45,
          trangThai: 'HOAT_DONG',
        },
        'corr-123',
      );

      expect(outbox.enqueueAndFlush).toHaveBeenCalledWith({
        eventType: EVENT_CATALOG.EV_01.eventType,
        routingKey: EVENT_CATALOG.EV_01.routingKey,
        producer: 'academic-service',
        correlationId: 'corr-123',
        data: {
          maSV: 'SV001',
          hoTen: 'Nguyễn Văn A',
          lop: 'K46D',
          maNganh: 'KTPM',
          gpa: 3.45,
          trangThai: 'HOAT_DONG',
        },
      });
    });

    it('phát EV-11 (ThaoTacQuanTrong) đúng cấu trúc audit.action', async () => {
      const outbox = { enqueueAndFlush: jest.fn().mockResolvedValue(undefined) };
      const svc = new AcademicEventsService(outbox as any, undefined);

      await svc.emitThaoTacQuanTrong({
        user: qtvUser,
        hanhDong: 'THEM_SINH_VIEN',
        doiTuong: 'SinhVien:SV001',
        correlationId: 'corr-456',
      });

      expect(outbox.enqueueAndFlush).toHaveBeenCalledWith({
        eventType: EVENT_CATALOG.EV_11.eventType,
        routingKey: EVENT_CATALOG.EV_11.routingKey,
        producer: 'academic-service',
        correlationId: 'corr-456',
        data: {
          nguoiThucHien: 'admin',
          vaiTro: 'QTV',
          hanhDong: 'THEM_SINH_VIEN',
          doiTuong: 'SinhVien:SV001',
          ketQua: 'THANH_CONG',
          diaChiIp: null,
        },
      });
    });

    it('không làm hỏng nghiệp vụ chính khi kênh sự kiện gặp lỗi', async () => {
      const outbox = {
        enqueueAndFlush: jest.fn().mockRejectedValue(new Error('DB down')),
      };
      const svc = new AcademicEventsService(outbox as any, undefined);

      await expect(
        svc.emitSinhVienThayDoi({
          maSV: 'SV001',
          hoTen: 'Test',
          lop: 'K46D',
          maNganh: 'KTPM',
          gpa: 3.0,
          trangThai: 'HOAT_DONG',
        }),
      ).resolves.toBeUndefined();
    });
  });

  describe('SinhVienService tích hợp sự kiện A8', () => {
    let svRepo: any;
    let nganhRepo: any;
    let events: any;
    let service: SinhVienService;

    beforeEach(() => {
      svRepo = {
        findOne: jest.fn(),
        create: jest.fn((d) => ({ trangThai: 'HOAT_DONG', ...d })),
        save: jest.fn(async (d) => d),
      };
      nganhRepo = {
        findOne: jest.fn().mockResolvedValue({
          maNganh: 'KTPM',
          trangThai: 'HOAT_DONG',
        }),
      };
      events = {
        emitSinhVienThayDoi: jest.fn().mockResolvedValue(undefined),
        emitThaoTacQuanTrong: jest.fn().mockResolvedValue(undefined),
      };
      service = new SinhVienService(svRepo, nganhRepo, events);
    });

    it('create sinh viên phát EV-01 và EV-11', async () => {
      svRepo.findOne.mockResolvedValue(null);
      const saved = await service.create(
        {
          maSV: 'sv099',
          hoTen: 'Trần Minh B',
          lop: 'K46D',
          maNganh: 'KTPM',
          gpa: 3.5,
        } as any,
        qtvUser,
        'cid-1',
      );

      expect(saved.maSV).toBe('SV099');
      expect(events.emitSinhVienThayDoi).toHaveBeenCalledWith(saved, 'cid-1');
      expect(events.emitThaoTacQuanTrong).toHaveBeenCalledWith(
        expect.objectContaining({
          hanhDong: 'THEM_SINH_VIEN',
          doiTuong: 'SinhVien:SV099',
        }),
      );
    });

    it('remove (xóa mềm) cập nhật NGUNG_HOAT_DONG và phát EV-01 + EV-11', async () => {
      svRepo.findOne.mockResolvedValue({
        maSV: 'SV001',
        hoTen: 'SV 1',
        lop: 'K46D',
        maNganh: 'KTPM',
        gpa: 3.2,
        trangThai: 'HOAT_DONG',
      });

      await service.remove('SV001', qtvUser, 'cid-2');

      expect(events.emitSinhVienThayDoi).toHaveBeenCalledWith(
        expect.objectContaining({
          maSV: 'SV001',
          trangThai: 'NGUNG_HOAT_DONG',
        }),
        'cid-2',
      );
      expect(events.emitThaoTacQuanTrong).toHaveBeenCalledWith(
        expect.objectContaining({
          hanhDong: 'XOA_SINH_VIEN',
          doiTuong: 'SinhVien:SV001',
        }),
      );
    });
  });
});
