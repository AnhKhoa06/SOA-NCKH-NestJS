import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CurrentUserPayload } from '@app/common';
import { DeTaiService } from './de-tai.service';

describe('DeTaiService - A2 createDeTai', () => {
  const gvUser: CurrentUserPayload = {
    sub: '3',
    username: 'GV001',
    role: 'GV',
    maDinhDanh: 'GV001',
  };

  const validDto = {
    tenDeTai: 'Nghiên cứu RAG',
    moTa: 'Mô tả chi tiết',
    tuKhoa: 'RAG, LLM',
    maNganh: 'KTPM',
    maDot: 1,
    gpaYeuCau: 2.5,
    chiTieu: 2,
  };

  const openDot = {
    maDot: 1,
    tenDot: 'Đợt 1',
    trangThai: 'DANG_MO',
    ngayMoDangKy: new Date(Date.now() - 86_400_000),
    ngayDongDangKy: new Date(Date.now() + 86_400_000),
  };

  let deTaiRepo: any;
  let dotRepo: any;
  let service: DeTaiService;
  const originalFetch = global.fetch;

  beforeEach(() => {
    deTaiRepo = {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ maDeTai: 1, ...x })),
    };
    dotRepo = {
      findOneBy: jest.fn().mockResolvedValue(openDot),
    };
    const config = new ConfigService({
      ACADEMIC_URL: 'http://localhost:3001',
      TOPIC_MAX_PER_GV: '5',
    });
    service = new DeTaiService(deTaiRepo, dotRepo, config);

    global.fetch = jest.fn(async (url: any) => {
      const s = String(url);
      if (s.includes('/giang-vien/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ maGV: 'GV001', hoTen: 'Giảng viên Thử', trangThai: 'HOAT_DONG' }),
        } as any;
      }
      if (s.includes('/nganh/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ maNganh: 'KTPM', trangThai: 'HOAT_DONG' }),
        } as any;
      }
      return { ok: false, status: 404 } as any;
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('tạo đề tài thành công với maGV từ token, trạng thái CHO_DUYET và mucTrung CHUA_KIEM_TRA', async () => {
    const res = await service.createDeTai({ ...validDto, maGV: 'GV999' }, gvUser, 'Bearer tok');
    expect(res.maGV).toBe('GV001');
    expect(res.maNganh).toBe('KTPM');
    expect(res.trangThai).toBe('CHO_DUYET');
    expect(res.mucTrung).toBe('CHUA_KIEM_TRA');
    expect(res.chiTieu).toBe(2);
    expect(res.soDaDuyet).toBe(0);
  });

  it('trả 404 khi ngành không tồn tại ở Academic', async () => {
    global.fetch = jest.fn(async (url: any) => {
      if (String(url).includes('/nganh/')) return { ok: false, status: 404 } as any;
      return {
        ok: true,
        status: 200,
        json: async () => ({ maGV: 'GV001', hoTen: 'Giảng viên Thử', trangThai: 'HOAT_DONG' }),
      } as any;
    });

    await expect(service.createDeTai(validDto, gvUser)).rejects.toThrow(NotFoundException);
  });

  it('trả 503 DICH_VU_KHONG_PHAN_HOI khi Academic không phản hồi', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(service.createDeTai(validDto, gvUser)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('trả 403 khi giảng viên đã NGUNG_HOAT_DONG', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ maGV: 'GV001', hoTen: 'GV', trangThai: 'NGUNG_HOAT_DONG' }),
    })) as any;

    await expect(service.createDeTai(validDto, gvUser)).rejects.toThrow(ForbiddenException);
  });

  it('trả 422 NGOAI_HAN khi đợt chưa mở hoặc hết hạn', async () => {
    dotRepo.findOneBy.mockResolvedValue({ ...openDot, trangThai: 'DA_DONG' });
    await expect(service.createDeTai(validDto, gvUser)).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('trả 409 VUOT_SO_DE_TAI khi giảng viên đã đủ 5 đề tài trong đợt', async () => {
    deTaiRepo.count.mockResolvedValue(5);
    await expect(service.createDeTai(validDto, gvUser)).rejects.toThrow(ConflictException);
  });
});
