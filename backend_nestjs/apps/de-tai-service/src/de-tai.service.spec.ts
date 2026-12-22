import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CurrentUserPayload } from '@app/common';
import { DeTaiService } from './de-tai.service';

describe('DeTaiService - A2 & A3', () => {
  const gvUser: CurrentUserPayload = {
    sub: '3',
    username: 'GV001',
    role: 'GV',
    maDinhDanh: 'GV001',
  };
  const gvKhacUser: CurrentUserPayload = {
    sub: '4',
    username: 'GV002',
    role: 'GV',
    maDinhDanh: 'GV002',
  };
  const qtvUser: CurrentUserPayload = {
    sub: '1',
    username: 'admin',
    role: 'QTV',
  };
  const svUser: CurrentUserPayload = {
    sub: '5',
    username: 'SV001',
    role: 'SV',
    maDinhDanh: 'SV001',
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

  const existingDeTai = () => ({
    maDeTai: 10,
    tenDeTai: 'Đề tài cũ',
    moTa: 'Mô tả cũ',
    tuKhoa: 'RAG',
    maGV: 'GV001',
    giangVienHuongDan: 'Giảng viên Thử',
    maNganh: 'KTPM',
    maDot: 1,
    gpaYeuCau: 2.5,
    chiTieu: 2,
    trangThai: 'DANG_MO',
    lyDoTuChoi: null,
    soDaDuyet: 0,
    mucTrung: 'THAP',
    daXoa: false,
  });

  let deTaiRepo: any;
  let dotRepo: any;
  let hoSoRepo: any;
  let qbMock: any;
  let service: DeTaiService;
  let approvedCount: number;
  const originalFetch = global.fetch;

  beforeEach(() => {
    approvedCount = 0;
    qbMock = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[existingDeTai()], 1]),
    };
    deTaiRepo = {
      count: jest.fn().mockResolvedValue(0),
      findOneBy: jest.fn().mockResolvedValue(existingDeTai()),
      createQueryBuilder: jest.fn().mockReturnValue(qbMock),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ maDeTai: 1, ...x })),
    };
    dotRepo = {
      findOneBy: jest.fn().mockResolvedValue({
        ...openDot,
        hanTongKet: new Date(Date.now() + 10 * 86_400_000),
      }),
      findBy: jest.fn().mockResolvedValue([openDot]),
    };
    hoSoRepo = {
      findOne: jest.fn(),
    };
    const config = new ConfigService({
      ACADEMIC_URL: 'http://localhost:3001',
      REGISTRATION_URL: 'http://localhost:3003',
      TOPIC_MAX_PER_GV: '5',
    });
    service = new DeTaiService(deTaiRepo, dotRepo, hoSoRepo, config);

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
      if (s.includes('/dang-ky')) {
        const total = s.includes('trangThai=DA_DUYET') ? approvedCount : 0;
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [], total }),
        } as any;
      }
      return { ok: false, status: 404 } as any;
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe('A2 createDeTai', () => {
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

  describe('A3 update & remove', () => {
    it('trả 403 khi GV sửa đề tài của giảng viên khác', async () => {
      await expect(
        service.update(10, { moTa: 'Sửa trộm' }, gvKhacUser),
      ).rejects.toThrow(ForbiddenException);
    });

    it('trả 409 khi đề tài vẫn còn đăng ký CHO_DUYET ở Registration', async () => {
      global.fetch = jest.fn(async (url: any) => {
        if (String(url).includes('trangThai=CHO_DUYET')) {
          return { ok: true, status: 200, json: async () => ({ data: [{}], total: 1 }) } as any;
        }
        return { ok: true, status: 200, json: async () => ({ data: [], total: 0 }) } as any;
      });

      await expect(service.update(10, { moTa: 'Sửa' }, gvUser)).rejects.toThrow(ConflictException);
      await expect(service.remove(10, gvUser)).rejects.toThrow(ConflictException);
    });

    it('trả 503 khi Registration không phản hồi lúc kiểm tra điều kiện sửa/xóa', async () => {
      global.fetch = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
      await expect(service.update(10, { moTa: 'Sửa' }, gvUser)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('đưa đề tài DANG_MO về CHO_DUYET nếu sửa tên, ngành, GPA hoặc chỉ tiêu', async () => {
      const res = await service.update(10, { tenDeTai: 'Tên đề tài mới' }, gvUser);
      expect(res.trangThai).toBe('CHO_DUYET');
      expect(res.tenDeTai).toBe('Tên đề tài mới');
    });

    it('giữ nguyên DANG_MO nếu chỉ sửa mô tả hoặc từ khóa', async () => {
      const res = await service.update(10, { moTa: 'Mô tả mới', tuKhoa: 'RAG, AI' }, gvUser);
      expect(res.trangThai).toBe('DANG_MO');
      expect(res.moTa).toBe('Mô tả mới');
    });

    it('QTV sửa được đề tài của GV bất kỳ', async () => {
      const res = await service.update(10, { chiTieu: 3 }, qtvUser);
      expect(res.chiTieu).toBe(3);
      expect(res.trangThai).toBe('CHO_DUYET');
    });

    it('xóa mềm đặt daXoa=true và trangThai=DA_HUY', async () => {
      const res = await service.remove(10, gvUser);
      expect(res.message).toContain('10');
      expect(deTaiRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ maDeTai: 10, daXoa: true, trangThai: 'DA_HUY' }),
      );
    });
  });

  describe('A4 duyet, tuChoi, dong, mo', () => {
    it('duyệt chuyển CHO_DUYET -> DANG_MO và xóa lý do từ chối cũ', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({
        ...existingDeTai(),
        trangThai: 'CHO_DUYET',
        lyDoTuChoi: 'Lý do cũ',
      });
      const res = await service.duyet(10);
      expect(res.trangThai).toBe('DANG_MO');
      expect(res.lyDoTuChoi).toBeNull();
    });

    it('duyệt sai trạng thái trả 409 TRANG_THAI_KHONG_HOP_LE', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({ ...existingDeTai(), trangThai: 'DANG_MO' });
      await expect(service.duyet(10)).rejects.toThrow(ConflictException);
    });

    it('từ chối thiếu lý do trả 400 THIEU_LY_DO', async () => {
      await expect(service.tuChoi(10, '   ')).rejects.toThrow(BadRequestException);
    });

    it('từ chối hợp lệ chuyển CHO_DUYET -> BI_TU_CHOI kèm lyDoTuChoi', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({ ...existingDeTai(), trangThai: 'CHO_DUYET' });
      const res = await service.tuChoi(10, 'Trùng đề tài năm trước');
      expect(res.trangThai).toBe('BI_TU_CHOI');
      expect(res.lyDoTuChoi).toBe('Trùng đề tài năm trước');
    });

    it('đóng chuyển DANG_MO -> DA_DONG và giữ nguyên soDaDuyet', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({
        ...existingDeTai(),
        trangThai: 'DANG_MO',
        soDaDuyet: 2,
      });
      const res = await service.dong(10);
      expect(res.trangThai).toBe('DA_DONG');
      expect(res.soDaDuyet).toBe(2);
    });

    it('mở chuyển DA_DONG -> DANG_MO và sai trạng thái trả 409', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({ ...existingDeTai(), trangThai: 'DA_DONG' });
      const res = await service.mo(10);
      expect(res.trangThai).toBe('DANG_MO');

      deTaiRepo.findOneBy.mockResolvedValue({ ...existingDeTai(), trangThai: 'CHO_DUYET' });
      await expect(service.mo(10)).rejects.toThrow(ConflictException);
    });
  });

  describe('A5 getAllDeTai & findOneForUser', () => {
    it('SV tra cứu danh sách bị giới hạn trạng thái DANG_MO, có phân trang và số chỗ còn lại', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({ ...existingDeTai(), soDaDuyet: 1, chiTieu: 3 });
      qbMock.getManyAndCount.mockResolvedValue([
        [{ ...existingDeTai(), soDaDuyet: 1, chiTieu: 3 }],
        1,
      ]);

      const res = await service.getAllDeTai({ q: 'RAG', maNganh: 'ktpm', page: 1, size: 10 }, svUser);
      expect(qbMock.andWhere).toHaveBeenCalledWith('dt.trangThai = :svTrangThai', {
        svTrangThai: 'DANG_MO',
      });
      expect(res.page).toBe(1);
      expect(res.size).toBe(10);
      expect(res.total).toBe(1);
      expect(res.totalPages).toBe(1);
      expect(res.data[0].soChoConLai).toBe(2);
      expect(res.data[0].ngayMoDangKy).toBe(openDot.ngayMoDangKy.toISOString());
      expect(res.data[0].ngayDongDangKy).toBe(openDot.ngayDongDangKy.toISOString());
    });

    it('GV tra cứu danh sách lọc theo (của mình OR DANG_MO), QTV thấy tất cả', async () => {
      await service.getAllDeTai({ maGV: 'GV001' }, gvUser);
      expect(qbMock.andWhere).toHaveBeenCalledWith('(dt.maGV = :myGV OR dt.trangThai = :gvMo)', {
        myGV: 'GV001',
        gvMo: 'DANG_MO',
      });

      qbMock.andWhere.mockClear();
      await service.getAllDeTai({ trangThai: 'CHO_DUYET' }, qtvUser);
      expect(qbMock.andWhere).toHaveBeenCalledWith('dt.trangThai = :filterTrangThai', {
        filterTrangThai: 'CHO_DUYET',
      });
    });

    it('SV không xem được chi tiết đề tài chưa mở (403), GV xem được đề tài CHO_DUYET của mình', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({
        ...existingDeTai(),
        maGV: 'GV001',
        trangThai: 'CHO_DUYET',
      });
      await expect(service.findOneForUser(10, svUser)).rejects.toThrow(ForbiddenException);
      await expect(service.findOneForUser(10, gvKhacUser)).rejects.toThrow(ForbiddenException);

      const own = await service.findOneForUser(10, gvUser);
      expect(own.maDeTai).toBe(10);
      expect(own.soChoConLai).toBe(2);
    });
  });

  describe('B2 chuyenTrangThai & chuyenTrangThaiQuaApi', () => {
    it('DA_DONG -> DANG_THUC_HIEN thành công khi QTV xác nhận, có đăng ký DA_DUYET và THUYET_MINH', async () => {
      approvedCount = 1;
      deTaiRepo.findOneBy.mockResolvedValue({
        ...existingDeTai(),
        trangThai: 'DA_DONG',
        soDaDuyet: 1,
      });
      hoSoRepo.findOne.mockResolvedValue({ maHoSo: 1, loai: 'THUYET_MINH' });

      const res = await service.chuyenTrangThaiQuaApi(
        10,
        { trangThai: 'DANG_THUC_HIEN' },
        qtvUser,
      );
      expect(res.trangThai).toBe('DANG_THUC_HIEN');
    });

    it('DA_DONG -> DANG_THUC_HIEN trả 422 HO_SO_THIEU nếu thiếu THUYET_MINH', async () => {
      approvedCount = 1;
      deTaiRepo.findOneBy.mockResolvedValue({
        ...existingDeTai(),
        trangThai: 'DA_DONG',
        soDaDuyet: 1,
      });
      hoSoRepo.findOne.mockResolvedValue(null);

      await expect(
        service.chuyenTrangThaiQuaApi(10, { trangThai: 'DANG_THUC_HIEN' }, qtvUser),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('DA_DONG -> DANG_THUC_HIEN trả 422 nếu Registration không có DA_DUYET dù bản sao còn số cũ', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({
        ...existingDeTai(),
        trangThai: 'DA_DONG',
        soDaDuyet: 1,
      });
      hoSoRepo.findOne.mockResolvedValue({ maHoSo: 1, loai: 'THUYET_MINH' });

      await expect(
        service.chuyenTrangThaiQuaApi(10, { trangThai: 'DANG_THUC_HIEN' }, qtvUser),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('DANG_THUC_HIEN -> CHO_NGHIEM_THU kiểm tra GV sở hữu, BAO_CAO_TONG_KET và hạn tổng kết', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({
        ...existingDeTai(),
        trangThai: 'DANG_THUC_HIEN',
      });
      hoSoRepo.findOne.mockResolvedValue({
        maHoSo: 2,
        loai: 'BAO_CAO_TONG_KET',
        ngayNop: new Date(Date.now() - 1000),
      });

      const res = await service.chuyenTrangThaiQuaApi(
        10,
        { trangThai: 'CHO_NGHIEM_THU' },
        gvUser,
      );
      expect(res.trangThai).toBe('CHO_NGHIEM_THU');

      // Quá hạn tổng kết -> 422 NGOAI_HAN
      deTaiRepo.findOneBy.mockResolvedValue({
        ...existingDeTai(),
        trangThai: 'DANG_THUC_HIEN',
      });
      hoSoRepo.findOne.mockResolvedValue({
        maHoSo: 2,
        loai: 'BAO_CAO_TONG_KET',
        ngayNop: new Date(Date.now() + 20 * 86_400_000),
      });
      await expect(
        service.chuyenTrangThaiQuaApi(10, { trangThai: 'CHO_NGHIEM_THU' }, gvUser),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('chuyển không hợp lệ (DANG_MO -> DA_NGHIEM_THU) trả 409 TRANG_THAI_KHONG_HOP_LE', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({ ...existingDeTai(), trangThai: 'DANG_MO' });
      await expect(
        service.chuyenTrangThaiQuaApi(10, { trangThai: 'DA_NGHIEM_THU' }, qtvUser),
      ).rejects.toThrow(ConflictException);
    });

    it('hàm dùng chung chuyenTrangThai cho hội đồng chuyển CHO_NGHIEM_THU -> DA_NGHIEM_THU / DANG_THUC_HIEN', async () => {
      deTaiRepo.findOneBy.mockResolvedValue({ ...existingDeTai(), trangThai: 'CHO_NGHIEM_THU' });
      const dat = await service.chuyenTrangThai(10, 'DA_NGHIEM_THU', 'GV001');
      expect(dat.trangThai).toBe('DA_NGHIEM_THU');

      deTaiRepo.findOneBy.mockResolvedValue({ ...existingDeTai(), trangThai: 'CHO_NGHIEM_THU' });
      const sua = await service.chuyenTrangThai(10, 'DANG_THUC_HIEN', 'GV001');
      expect(sua.trangThai).toBe('DANG_THUC_HIEN');
    });
  });
});
