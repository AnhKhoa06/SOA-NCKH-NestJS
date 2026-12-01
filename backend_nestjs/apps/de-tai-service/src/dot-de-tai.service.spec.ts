import { BadRequestException, ConflictException } from '@nestjs/common';
import { DeTai } from './de-tai.entity';
import { DotDeTai } from './dot-de-tai.entity';
import { DotDeTaiService } from './dot-de-tai.service';

describe('DotDeTaiService - B1', () => {
  let dotRepo: any;
  let deTaiRepo: any;
  let managerMock: any;
  let dataSourceMock: any;
  let qbMock: any;
  let service: DotDeTaiService;

  const dayMs = 86_400_000;
  const makeFutureDates = (offsetDays = 1) => {
    const base = Date.now() + offsetDays * dayMs;
    return {
      ngayMoDangKy: new Date(base).toISOString(),
      ngayDongDangKy: new Date(base + 5 * dayMs).toISOString(),
      hanTienDo: new Date(base + 15 * dayMs).toISOString(),
      hanTongKet: new Date(base + 25 * dayMs).toISOString(),
      ngayNghiemThu: new Date(base + 30 * dayMs).toISOString(),
    };
  };

  beforeEach(() => {
    qbMock = {
      andWhere: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      getMany: jest.fn().mockResolvedValue([]),
    };
    dotRepo = {
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ maDot: 1, ...x })),
      findOneBy: jest.fn(),
      remove: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(qbMock),
    };
    deTaiRepo = {
      count: jest.fn().mockResolvedValue(0),
    };
    managerMock = {
      save: jest.fn(async (_entity, x) => x),
      update: jest.fn().mockResolvedValue({ affected: 2 }),
    };
    dataSourceMock = {
      transaction: jest.fn(async (cb) => cb(managerMock)),
    };
    service = new DotDeTaiService(dotRepo, deTaiRepo, dataSourceMock);
  });

  it('tạo đợt với 5 mốc sai thứ tự trả 400 MOC_THOI_GIAN_KHONG_HOP_LE', async () => {
    const d = makeFutureDates(1);
    await expect(
      service.create({
        tenDot: 'Đợt 1',
        namHoc: '2026-2027',
        ...d,
        ngayDongDangKy: d.ngayMoDangKy, // bằng ngày mở -> sai
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('tạo đợt tương lai tự gán trạng thái SAP_MO, đợt đang diễn ra tự gán DANG_MO', async () => {
    const sapMo = await service.create({
      tenDot: 'Đợt sắp mở',
      namHoc: '2026-2027',
      ...makeFutureDates(2),
    });
    expect(sapMo.trangThai).toBe('SAP_MO');

    const dangMo = await service.create({
      tenDot: 'Đợt đang mở',
      namHoc: '2026-2027',
      ...makeFutureDates(-1),
    });
    expect(dangMo.trangThai).toBe('DANG_MO');
  });

  it('cấm sửa mốc thời gian của đợt đã DA_DONG (409)', async () => {
    dotRepo.findOneBy.mockResolvedValue({
      maDot: 1,
      tenDot: 'Đợt cũ',
      namHoc: '2025-2026',
      trangThai: 'DA_DONG',
      ...makeFutureDates(-40),
    });

    await expect(
      service.update(1, { ngayDongDangKy: new Date(Date.now() + dayMs).toISOString() }),
    ).rejects.toThrow(ConflictException);
  });

  it('đóng sớm đợt chuyển đợt và các đề tài DANG_MO thuộc đợt sang DA_DONG', async () => {
    dotRepo.findOneBy.mockResolvedValue({
      maDot: 1,
      tenDot: 'Đợt 1',
      namHoc: '2026-2027',
      trangThai: 'DANG_MO',
      ...makeFutureDates(-1),
    });

    const res = await service.dong(1);
    expect(res.trangThai).toBe('DA_DONG');
    expect(managerMock.save).toHaveBeenCalledWith(
      DotDeTai,
      expect.objectContaining({ maDot: 1, trangThai: 'DA_DONG' }),
    );
    expect(managerMock.update).toHaveBeenCalledWith(
      DeTai,
      { maDot: 1, trangThai: 'DANG_MO', daXoa: false },
      { trangThai: 'DA_DONG' },
    );
  });

  it('capNhatTrangThaiTuDong chuyển SAP_MO -> DANG_MO và DANG_MO -> DA_DONG', async () => {
    const now = Date.now();
    qbMock.getMany.mockResolvedValue([
      {
        maDot: 1,
        tenDot: 'Đợt mở',
        namHoc: '2026-2027',
        trangThai: 'SAP_MO',
        ngayMoDangKy: new Date(now - 1000),
        ngayDongDangKy: new Date(now + dayMs),
        hanTienDo: new Date(now + 2 * dayMs),
        hanTongKet: new Date(now + 3 * dayMs),
        ngayNghiemThu: new Date(now + 4 * dayMs),
      },
      {
        maDot: 2,
        tenDot: 'Đợt hết hạn',
        namHoc: '2026-2027',
        trangThai: 'DANG_MO',
        ngayMoDangKy: new Date(now - 5 * dayMs),
        ngayDongDangKy: new Date(now - 1000),
        hanTienDo: new Date(now + 2 * dayMs),
        hanTongKet: new Date(now + 3 * dayMs),
        ngayNghiemThu: new Date(now + 4 * dayMs),
      },
    ]);

    const changed = await service.capNhatTrangThaiTuDong(now);
    expect(changed).toBe(2);
    expect(dotRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ maDot: 1, trangThai: 'DANG_MO' }),
    );
    expect(managerMock.update).toHaveBeenCalledWith(
      DeTai,
      { maDot: 2, trangThai: 'DANG_MO', daXoa: false },
      { trangThai: 'DA_DONG' },
    );
  });
});
