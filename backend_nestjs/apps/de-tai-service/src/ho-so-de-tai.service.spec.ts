import {
  BadRequestException,
  ForbiddenException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import type { CurrentUserPayload } from '@app/common';
import { HoSoDeTaiService } from './ho-so-de-tai.service';

describe('HoSoDeTaiService - B3', () => {
  const gvUser: CurrentUserPayload = {
    sub: '3',
    username: 'GV001',
    role: 'GV',
    maDinhDanh: 'GV001',
  };
  const svUser: CurrentUserPayload = {
    sub: '5',
    username: 'SV001',
    role: 'SV',
    maDinhDanh: 'SV001',
  };
  const qtvUser: CurrentUserPayload = {
    sub: '1',
    username: 'admin',
    role: 'QTV',
  };

  let tmpDir: string;
  let hoSoRepo: any;
  let deTaiRepo: any;
  let dotRepo: any;
  let service: HoSoDeTaiService;
  const originalFetch = global.fetch;

  const makeFile = (name = 'baocao.pdf', size = 1024): Express.Multer.File =>
    ({
      originalname: name,
      size,
      buffer: Buffer.from('test-content'),
    }) as Express.Multer.File;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hoso-test-'));
    hoSoRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ maHoSo: 1, ngayNop: new Date(), ...x })),
    };
    deTaiRepo = {
      findOneBy: jest.fn().mockResolvedValue({
        maDeTai: 10,
        maGV: 'GV001',
        maDot: 1,
        daXoa: false,
      }),
    };
    dotRepo = {
      findOneBy: jest.fn().mockResolvedValue({
        maDot: 1,
        hanTienDo: new Date(Date.now() + 5 * 86_400_000),
        hanTongKet: new Date(Date.now() + 10 * 86_400_000),
      }),
    };
    const config = new ConfigService({
      REGISTRATION_URL: 'http://localhost:3003',
      FILE_TYPES: '.pdf,.docx',
      FILE_MAX_MB: '1',
      UPLOAD_DIR: tmpDir,
    });
    service = new HoSoDeTaiService(hoSoRepo, deTaiRepo, dotRepo, config);

    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ maSV: 'SV001', trangThai: 'DA_DUYET' }], total: 1 }),
    })) as any;
  });

  afterEach(async () => {
    global.fetch = originalFetch;
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('tạo phiên bản mới (v1 -> v2) không ghi đè khi SV có đăng ký DA_DUYET nộp hợp lệ', async () => {
    const res1 = await service.nopHoSo(10, 'BAO_CAO_TONG_KET', makeFile('v1.pdf'), svUser);
    expect(res1.phienBan).toBe(1);
    expect(res1.nguoiNop).toBe('SV001');

    hoSoRepo.findOne.mockResolvedValue({ maHoSo: 1, phienBan: 1 });
    const res2 = await service.nopHoSo(10, 'BAO_CAO_TONG_KET', makeFile('v2.docx'), gvUser);
    expect(res2.phienBan).toBe(2);
    expect(res2.nguoiNop).toBe('GV001');
  });

  it('từ chối định dạng tệp không hợp lệ (.exe -> 400) và tệp quá dung lượng (413)', async () => {
    await expect(
      service.nopHoSo(10, 'THUYET_MINH', makeFile('virus.exe'), gvUser),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.nopHoSo(10, 'THUYET_MINH', makeFile('lon.pdf', 2 * 1024 * 1024), gvUser),
    ).rejects.toThrow(PayloadTooLargeException);
  });

  it('từ chối SV chưa được duyệt đăng ký (403) và nộp quá hạn đợt (422 NGOAI_HAN)', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: [], total: 0 }),
    })) as any;

    await expect(
      service.nopHoSo(10, 'BAO_CAO_TIEN_DO', makeFile('td.pdf'), svUser),
    ).rejects.toThrow(ForbiddenException);

    dotRepo.findOneBy.mockResolvedValue({
      maDot: 1,
      hanTienDo: new Date(Date.now() - 1000),
      hanTongKet: new Date(Date.now() + 10 * 86_400_000),
    });
    await expect(
      service.nopHoSo(10, 'BAO_CAO_TIEN_DO', makeFile('td.pdf'), gvUser),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('QTV xem được danh sách hồ sơ của đề tài', async () => {
    hoSoRepo.find.mockResolvedValue([
      {
        maHoSo: 1,
        maDeTai: 10,
        loai: 'THUYET_MINH',
        phienBan: 1,
        duongDan: 'uploads/de-tai-10/a.pdf',
        tenTep: 'a.pdf',
        kichThuoc: 500,
        nguoiNop: 'GV001',
        ngayNop: new Date(),
      },
    ]);
    const list = await service.danhSachHoSo(10, qtvUser);
    expect(list).toHaveLength(1);
    expect(list[0].loai).toBe('THUYET_MINH');
  });
});
