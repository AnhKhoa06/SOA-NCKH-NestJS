import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CurrentUserPayload } from '@app/common';
import { EVENT_CATALOG } from '@app/events';
import { HoiDongService } from './hoi-dong.service';

describe('HoiDongService (FR-28, FR-29: B2 -> B7)', () => {
  const qtvUser: CurrentUserPayload = {
    sub: '1',
    username: 'admin',
    role: 'QTV',
  };
  const gvChuTich: CurrentUserPayload = {
    sub: '2',
    username: 'GV002',
    role: 'GV',
    maDinhDanh: 'GV002',
  };
  const gvThuKy: CurrentUserPayload = {
    sub: '3',
    username: 'GV003',
    role: 'GV',
    maDinhDanh: 'GV003',
  };
  const gvPhanBien: CurrentUserPayload = {
    sub: '4',
    username: 'GV004',
    role: 'GV',
    maDinhDanh: 'GV004',
  };
  const gvNgoai: CurrentUserPayload = {
    sub: '9',
    username: 'GV009',
    role: 'GV',
    maDinhDanh: 'GV009',
  };

  const lecturerDb: Record<
    string,
    { maGV: string; hoTen: string; maKhoa: string; trangThai: string }
  > = {
    GV001: { maGV: 'GV001', hoTen: 'GV Hướng dẫn', maKhoa: 'CNTT', trangThai: 'HOAT_DONG' },
    GV002: { maGV: 'GV002', hoTen: 'Chủ tịch', maKhoa: 'TOAN', trangThai: 'HOAT_DONG' },
    GV003: { maGV: 'GV003', hoTen: 'Thư ký', maKhoa: 'LY', trangThai: 'HOAT_DONG' },
    GV004: { maGV: 'GV004', hoTen: 'Phản biện', maKhoa: 'HOA', trangThai: 'HOAT_DONG' },
    GV005: { maGV: 'GV005', hoTen: 'Cùng khoa CNTT', maKhoa: 'CNTT', trangThai: 'HOAT_DONG' },
  };

  const validMembers = [
    { maGV: 'GV002', vaiTro: 'CHU_TICH' },
    { maGV: 'GV003', vaiTro: 'THU_KY' },
    { maGV: 'GV004', vaiTro: 'PHAN_BIEN' },
  ];

  const deTaiChoNghiemThu = {
    maDeTai: 10,
    tenDeTai: 'Nghiên cứu hệ thống gợi ý RAG',
    maGV: 'GV001',
    giangVienHuongDan: 'GV Hướng dẫn',
    trangThai: 'CHO_NGHIEM_THU',
    maDot: 1,
    daXoa: false,
  };

  let repo: any;
  let tvRepo: any;
  let diemRepo: any;
  let deTaiRepo: any;
  let dotRepo: any;
  let deTaiService: any;
  let httpClient: any;
  let rabbitmq: any;
  let service: HoiDongService;

  beforeEach(() => {
    repo = {
      findOne: jest.fn(),
      find: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((d) => ({ maHoiDong: 1, ...d })),
      save: jest.fn(async (d) => ({ maHoiDong: d.maHoiDong ?? 1, ...d })),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    tvRepo = {
      create: jest.fn((d) => d),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    diemRepo = {
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((d) => d),
      save: jest.fn(async (d) => d),
    };
    deTaiRepo = {
      findOne: jest.fn().mockResolvedValue({ ...deTaiChoNghiemThu }),
      findBy: jest.fn().mockResolvedValue([{ ...deTaiChoNghiemThu }]),
    };
    dotRepo = {
      findOne: jest.fn().mockResolvedValue({ maDot: 1, namHoc: '2026-2027' }),
    };
    deTaiService = {
      chuyenTrangThai: jest.fn(async (maDeTai: number, dich: string) => ({
        ...deTaiChoNghiemThu,
        maDeTai,
        trangThai: dich,
      })),
    };
    httpClient = {
      get: jest.fn(async (url: string) => {
        const maGV = decodeURIComponent(url.split('/').pop() || '').toUpperCase();
        const found = lecturerDb[maGV];
        if (!found) {
          const err: any = new Error('Not found');
          err.response = { status: 404 };
          throw err;
        }
        return found;
      }),
    };
    rabbitmq = {
      publish: jest.fn().mockResolvedValue(true),
    };

    const config = new ConfigService({
      ACADEMIC_URL: 'http://localhost:3001',
      COUNCIL_MIN_MEMBERS: '3',
      PASS_SCORE: '5.0',
      SCORE_WEIGHTS: 'NOI_DUNG:0.2,PHUONG_PHAP:0.2,KET_QUA:0.4,BAO_CAO:0.2',
    });

    service = new HoiDongService(
      repo,
      tvRepo,
      diemRepo,
      deTaiRepo,
      dotRepo,
      deTaiService,
      config,
      httpClient,
      rabbitmq,
    );
  });

  describe('B2 & B3: Lập hội đồng và kiểm tra xung đột lợi ích (BR-20)', () => {
    it('chặn lập hội đồng nếu đề tài không ở CHO_NGHIEM_THU (409)', async () => {
      deTaiRepo.findOne.mockResolvedValue({
        ...deTaiChoNghiemThu,
        trangThai: 'DANG_THUC_HIEN',
      });

      await expect(
        service.create(
          { tenHoiDong: 'HĐ 1', maDeTai: 10, thanhViens: validMembers },
          qtvUser,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('chặn số lượng thành viên chẵn hoặc < 3 (422 HOI_DONG_KHONG_HOP_LE)', async () => {
      await expect(
        service.create(
          {
            tenHoiDong: 'HĐ 1',
            maDeTai: 10,
            thanhViens: [
              { maGV: 'GV002', vaiTro: 'CHU_TICH' },
              { maGV: 'GV003', vaiTro: 'THU_KY' },
            ],
          },
          qtvUser,
        ),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('chặn nếu thiếu Chủ tịch hoặc Thư ký (422)', async () => {
      await expect(
        service.create(
          {
            tenHoiDong: 'HĐ 1',
            maDeTai: 10,
            thanhViens: [
              { maGV: 'GV002', vaiTro: 'CHU_TICH' },
              { maGV: 'GV003', vaiTro: 'PHAN_BIEN' },
              { maGV: 'GV004', vaiTro: 'UY_VIEN' },
            ],
          },
          qtvUser,
        ),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('chặn tuyệt đối GVHD tham gia hội đồng (422 XUNG_DOT_LOI_ICH)', async () => {
      await expect(
        service.create(
          {
            tenHoiDong: 'HĐ 1',
            maDeTai: 10,
            thanhViens: [
              { maGV: 'GV001', vaiTro: 'CHU_TICH' },
              { maGV: 'GV003', vaiTro: 'THU_KY' },
              { maGV: 'GV004', vaiTro: 'PHAN_BIEN' },
            ],
            xacNhanNgoaiLe: true,
            lyDoNgoaiLe: 'Thử ngoại lệ',
          },
          qtvUser,
        ),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('chặn thành viên cùng khoa với GVHD nếu chưa xác nhận ngoại lệ (422 XUNG_DOT_LOI_ICH)', async () => {
      await expect(
        service.create(
          {
            tenHoiDong: 'HĐ 1',
            maDeTai: 10,
            thanhViens: [
              { maGV: 'GV005', vaiTro: 'CHU_TICH' },
              { maGV: 'GV003', vaiTro: 'THU_KY' },
              { maGV: 'GV004', vaiTro: 'PHAN_BIEN' },
            ],
          },
          qtvUser,
        ),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('bắt buộc có lý do khi xác nhận ngoại lệ cùng khoa (400 THIEU_LY_DO)', async () => {
      await expect(
        service.create(
          {
            tenHoiDong: 'HĐ 1',
            maDeTai: 10,
            thanhViens: [
              { maGV: 'GV005', vaiTro: 'CHU_TICH' },
              { maGV: 'GV003', vaiTro: 'THU_KY' },
              { maGV: 'GV004', vaiTro: 'PHAN_BIEN' },
            ],
            xacNhanNgoaiLe: true,
            lyDoNgoaiLe: '   ',
          },
          qtvUser,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('cho phép ngoại lệ cùng khoa kèm lý do và phát EV-11 ghi nhật ký', async () => {
      repo.findOne.mockResolvedValue(null);

      const res = await service.create(
        {
          tenHoiDong: 'HĐ Ngoại Lệ',
          maDeTai: 10,
          thanhViens: [
            { maGV: 'GV005', vaiTro: 'CHU_TICH' },
            { maGV: 'GV003', vaiTro: 'THU_KY' },
            { maGV: 'GV004', vaiTro: 'PHAN_BIEN' },
          ],
          xacNhanNgoaiLe: true,
          lyDoNgoaiLe: 'Thiếu giảng viên chuyên sâu khác khoa',
        },
        qtvUser,
      );

      expect(res.lyDoNgoaiLe).toBe('Thiếu giảng viên chuyên sâu khác khoa');
      expect(rabbitmq.publish).toHaveBeenCalledWith(
        EVENT_CATALOG.EV_11.routingKey,
        expect.objectContaining({
          eventType: EVENT_CATALOG.EV_11.eventType,
          data: expect.objectContaining({
            hanhDong: 'NGOAI_LE_XUNG_DOT_HOI_DONG',
          }),
        }),
      );
    });

    it('trả 503 khi Academic Service không phản hồi', async () => {
      httpClient.get.mockRejectedValue(
        new ServiceUnavailableException('Dịch vụ học vụ không phản hồi'),
      );

      await expect(
        service.create(
          { tenHoiDong: 'HĐ 1', maDeTai: 10, thanhViens: validMembers },
          qtvUser,
        ),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('B4: Chốt hội đồng (PATCH /hoi-dong/:id/chot)', () => {
    it('chuyển NHAP -> DA_CHOT và phát EV-15 (HoiDongDuocLap)', async () => {
      repo.findOne.mockResolvedValue({
        maHoiDong: 1,
        tenHoiDong: 'HĐ 1',
        maDeTai: 10,
        trangThai: 'NHAP',
        thanhViens: validMembers,
        diems: [],
      });

      const res = await service.chotHoiDong(
        1,
        { ngayHop: '2026-12-25T09:00:00.000Z', diaDiem: 'Phòng B204' },
        qtvUser,
      );

      expect(res.trangThai).toBe('DA_CHOT');
      expect(rabbitmq.publish).toHaveBeenCalledWith(
        EVENT_CATALOG.EV_15.routingKey,
        expect.objectContaining({
          eventType: EVENT_CATALOG.EV_15.eventType,
          data: expect.objectContaining({
            maHoiDong: 1,
            maDeTai: 10,
            namHoc: '2026-2027',
            thanhVien: [
              { maGV: 'GV002', vaiTro: 'CHU_TICH' },
              { maGV: 'GV003', vaiTro: 'THU_KY' },
              { maGV: 'GV004', vaiTro: 'PHAN_BIEN' },
            ],
          }),
        }),
      );
    });
  });

  describe('B5: Chấm điểm (PUT /hoi-dong/:id/diem)', () => {
    it('chặn GV không phải thành viên hội đồng (403)', async () => {
      repo.findOne.mockResolvedValue({
        maHoiDong: 1,
        maDeTai: 10,
        trangThai: 'DA_CHOT',
        thanhViens: validMembers,
        diems: [],
      });

      await expect(
        service.chamDiem(
          1,
          { diems: [{ tieuChi: 'NOI_DUNG', diem: 8 }] },
          gvNgoai,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('chặn điểm ngoài khoảng 0..10 hoặc tiêu chí sai (400)', async () => {
      repo.findOne.mockResolvedValue({
        maHoiDong: 1,
        maDeTai: 10,
        trangThai: 'DA_CHOT',
        thanhViens: validMembers,
        diems: [],
      });

      await expect(
        service.chamDiem(
          1,
          { diems: [{ tieuChi: 'NOI_DUNG', diem: 11 }] },
          gvChuTich,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.chamDiem(
          1,
          { diems: [{ tieuChi: 'KHONG_TON_TAI', diem: 8 }] },
          gvChuTich,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('lưu điểm hợp lệ và tính điểm thành viên có trọng số (20/20/40/20)', async () => {
      const savedScores = [
        { maHoiDong: 1, maGV: 'GV002', tieuChi: 'NOI_DUNG', diem: 8, nhanXet: null },
        { maHoiDong: 1, maGV: 'GV002', tieuChi: 'PHUONG_PHAP', diem: 7, nhanXet: null },
        { maHoiDong: 1, maGV: 'GV002', tieuChi: 'KET_QUA', diem: 9, nhanXet: null },
        { maHoiDong: 1, maGV: 'GV002', tieuChi: 'BAO_CAO', diem: 8, nhanXet: null },
      ];
      repo.findOne
        .mockResolvedValueOnce({
          maHoiDong: 1,
          tenHoiDong: 'HĐ 1',
          maDeTai: 10,
          trangThai: 'DA_CHOT',
          thanhViens: validMembers,
          diems: [],
        })
        .mockResolvedValueOnce({
          maHoiDong: 1,
          tenHoiDong: 'HĐ 1',
          maDeTai: 10,
          trangThai: 'DA_CHOT',
          thanhViens: validMembers,
          diems: savedScores,
        });

      const res = await service.chamDiem(
        1,
        {
          diems: [
            { tieuChi: 'NOI_DUNG', diem: 8 },
            { tieuChi: 'PHUONG_PHAP', diem: 7 },
            { tieuChi: 'KET_QUA', diem: 9 },
            { tieuChi: 'BAO_CAO', diem: 8 },
          ],
        },
        gvChuTich,
      );

      // 8*0.2 + 7*0.2 + 9*0.4 + 8*0.2 = 1.6 + 1.4 + 3.6 + 1.6 = 8.2
      expect(res.diemCuaToi?.diemThanhVien).toBe(8.2);
      expect(diemRepo.save).toHaveBeenCalledTimes(1);
    });
  });

  describe('B6: Chốt điểm và kết luận (PATCH /hoi-dong/:id/chot-diem)', () => {
    const buildAllScores = (score: number) =>
      validMembers.flatMap((tv) =>
        ['NOI_DUNG', 'PHUONG_PHAP', 'KET_QUA', 'BAO_CAO'].map((tieuChi) => ({
          maHoiDong: 1,
          maGV: tv.maGV,
          tieuChi,
          diem: score,
        })),
      );

    it('chặn người không phải Chủ tịch chốt điểm (403)', async () => {
      repo.findOne.mockResolvedValue({
        maHoiDong: 1,
        maDeTai: 10,
        trangThai: 'DA_CHOT',
        thanhViens: validMembers,
        diems: buildAllScores(8),
      });

      await expect(service.chotDiem(1, gvThuKy)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('chặn chốt điểm nếu còn thành viên chưa chấm đủ (409 CHUA_DU_DIEM)', async () => {
      repo.findOne.mockResolvedValue({
        maHoiDong: 1,
        maDeTai: 10,
        trangThai: 'DA_CHOT',
        thanhViens: validMembers,
        diems: [
          { maHoiDong: 1, maGV: 'GV002', tieuChi: 'NOI_DUNG', diem: 8 },
        ],
      });

      await expect(service.chotDiem(1, gvChuTich)).rejects.toThrow(
        ConflictException,
      );
    });

    it('đạt (>= 5.0): gọi DeTaiService.chuyenTrangThai -> DA_NGHIEM_THU và phát EV-16', async () => {
      repo.findOne.mockResolvedValue({
        maHoiDong: 1,
        tenHoiDong: 'HĐ 1',
        maDeTai: 10,
        trangThai: 'DA_CHOT',
        thanhViens: validMembers,
        diems: buildAllScores(8.5),
      });

      const res = await service.chotDiem(1, gvChuTich);

      expect(res.diemTrungBinh).toBe(8.5);
      expect(res.ketLuan).toBe('DAT');
      expect(res.trangThai).toBe('DA_CHOT_DIEM');
      expect(deTaiService.chuyenTrangThai).toHaveBeenCalledWith(
        10,
        'DA_NGHIEM_THU',
        'GV002',
      );
      expect(rabbitmq.publish).toHaveBeenCalledWith(
        EVENT_CATALOG.EV_16.routingKey,
        expect.objectContaining({
          eventType: EVENT_CATALOG.EV_16.eventType,
          data: expect.objectContaining({
            maDeTai: 10,
            maGV: 'GV001',
            ketLuan: 'DAT',
            diemTB: 8.5,
          }),
        }),
      );
    });

    it('chưa đạt lần 1 (< 5.0): quay lại DANG_THUC_HIEN qua DeTaiService.chuyenTrangThai', async () => {
      repo.count.mockResolvedValue(0);
      repo.findOne.mockResolvedValue({
        maHoiDong: 1,
        tenHoiDong: 'HĐ 1',
        maDeTai: 10,
        trangThai: 'DA_CHOT',
        thanhViens: validMembers,
        diems: buildAllScores(4.0),
      });

      const res = await service.chotDiem(1, gvChuTich);

      expect(res.ketLuan).toBe('CHUA_DAT');
      expect(res.canQtvQuyetDinh).toBe(false);
      expect(deTaiService.chuyenTrangThai).toHaveBeenCalledWith(
        10,
        'DANG_THUC_HIEN',
        'GV002',
      );
    });

    it('chưa đạt lần 2 (đã chỉnh sửa 1 lần trước đó): không tự trả về DANG_THUC_HIEN, báo QTV quyết định', async () => {
      repo.count.mockResolvedValue(1);
      repo.findOne.mockResolvedValue({
        maHoiDong: 2,
        tenHoiDong: 'HĐ 2',
        maDeTai: 10,
        trangThai: 'DA_CHOT',
        thanhViens: validMembers,
        diems: buildAllScores(4.5),
      });

      const res = await service.chotDiem(2, gvChuTich);

      expect(res.ketLuan).toBe('CHUA_DAT');
      expect(res.canQtvQuyetDinh).toBe(true);
      expect(deTaiService.chuyenTrangThai).not.toHaveBeenCalled();
    });
  });

  describe('B7: Tra cứu hội đồng', () => {
    it('chặn GV không liên quan xem chi tiết hội đồng (403)', async () => {
      repo.findOne.mockResolvedValue({
        maHoiDong: 1,
        tenHoiDong: 'HĐ 1',
        maDeTai: 10,
        trangThai: 'DA_CHOT',
        thanhViens: validMembers,
        diems: [],
      });

      await expect(service.findOne(1, gvNgoai)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('cho phép thành viên hội đồng và QTV xem chi tiết bảng điểm', async () => {
      repo.findOne.mockResolvedValue({
        maHoiDong: 1,
        tenHoiDong: 'HĐ 1',
        maDeTai: 10,
        trangThai: 'DA_CHOT',
        thanhViens: validMembers,
        diems: [],
      });

      const resGv = await service.findOne(1, gvPhanBien);
      const resQtv = await service.findOne(1, qtvUser);

      expect(resGv.maHoiDong).toBe(1);
      expect(resQtv.tieuChiTrongSo).toHaveLength(4);
    });
  });
});
