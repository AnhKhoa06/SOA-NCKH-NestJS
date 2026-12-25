import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import type { CurrentUserPayload } from '@app/common';
import {
  EVENT_CATALOG,
  RabbitMqService,
  buildEventEnvelope,
} from '@app/events';
import { DeTai } from '../de-tai.entity';
import { KinhPhiDeTai } from './kinh-phi-de-tai.entity';
import { MucChiKinhPhi } from './muc-chi-kinh-phi.entity';
import {
  ChuyenTrangThaiKinhPhiDto,
  UpsertKinhPhiDto,
} from './kinh-phi.dto';

@Injectable()
export class KinhPhiService {
  private readonly logger = new Logger(KinhPhiService.name);
  private readonly defaultMaxBudget: number;
  private readonly registrationUrl: string;

  constructor(
    @InjectRepository(KinhPhiDeTai)
    private readonly kinhPhiRepo: Repository<KinhPhiDeTai>,
    @InjectRepository(MucChiKinhPhi)
    private readonly mucChiRepo: Repository<MucChiKinhPhi>,
    @InjectRepository(DeTai)
    private readonly deTaiRepo: Repository<DeTai>,
    private readonly dataSource: DataSource,
    config: ConfigService,
    @Optional() private readonly rabbitmq?: RabbitMqService,
  ) {
    this.defaultMaxBudget = Number(config.get('BUDGET_MAX_VND', 4_000_000));
    this.registrationUrl = config.get<string>(
      'REGISTRATION_URL',
      'http://localhost:3003',
    );
  }

  private chuanHoaMa(ma?: string | null): string {
    return (ma ?? '').trim().toUpperCase();
  }

  private async timDeTai(maDeTai: number): Promise<DeTai> {
    const dt = await this.deTaiRepo.findOneBy({ maDeTai, daXoa: false });
    if (!dt) {
      throw new NotFoundException(`Không tìm thấy đề tài #${maDeTai}`);
    }
    return dt;
  }

  private async layNhomSinhVien(
    maDeTai: number,
    auth?: string,
  ): Promise<
    Array<{
      maDangKy?: number;
      maSV: string;
      hoTen: string | null;
      lop: string | null;
      vaiTroNhom?: string;
    }>
  > {
    if (!auth) return [];
    try {
      const res = await fetch(
        `${this.registrationUrl}/dang-ky/nhom-sinh-vien?maDeTai=${maDeTai}`,
        {
          headers: { Authorization: auth },
          signal: AbortSignal.timeout(2500),
        },
      );
      if (!res.ok) return [];
      const body = (await res.json()) as {
        byDeTai?: Record<string, any[]>;
      };
      return body?.byDeTai?.[String(maDeTai)] ?? [];
    } catch {
      return [];
    }
  }

  private async kiemTraQuyenXem(
    deTai: DeTai,
    user: CurrentUserPayload,
    auth?: string,
  ): Promise<
    Array<{
      maDangKy?: number;
      maSV: string;
      hoTen: string | null;
      lop: string | null;
      vaiTroNhom?: string;
    }>
  > {
    const nhomSV = await this.layNhomSinhVien(deTai.maDeTai, auth);
    if (user.role === 'QTV') return nhomSV;
    if (user.role === 'GV') {
      const myGV = this.chuanHoaMa(user.maDinhDanh);
      if (
        deTai.trangThai !== 'DANG_MO' &&
        (!myGV || this.chuanHoaMa(deTai.maGV) !== myGV)
      ) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'KHONG_DU_QUYEN',
          message: 'Bạn chỉ được xem kinh phí đề tài mình phụ trách',
        });
      }
      return nhomSV;
    }
    // SV: chỉ xem kinh phí đề tài mà mình đã được duyệt tham gia
    const mySV = this.chuanHoaMa(user.maDinhDanh);
    const inGroup = nhomSV.some((s) => this.chuanHoaMa(s.maSV) === mySV);
    if (!inGroup) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Sinh viên chỉ được xem kinh phí của đề tài mình tham gia',
      });
    }
    return nhomSV;
  }

  private kiemTraQuyenSua(deTai: DeTai, user: CurrentUserPayload): void {
    if (user.role === 'QTV') return;
    if (user.role === 'GV') {
      const myGV = this.chuanHoaMa(user.maDinhDanh);
      if (myGV && this.chuanHoaMa(deTai.maGV) === myGV) return;
    }
    throw new ForbiddenException({
      statusCode: 403,
      code: 'KHONG_DU_QUYEN',
      message: 'Chỉ quản trị viên hoặc giảng viên hướng dẫn mới được lập/sửa dự toán kinh phí',
    });
  }

  private kiemTraTrangThaiDeTaiChoKinhPhi(deTai: DeTai): void {
    if (deTai.trangThai === 'CHO_DUYET') {
      throw new BadRequestException({
        statusCode: 400,
        code: 'DE_TAI_CHUA_DUOC_DUYET',
        message:
          'Đề tài đang chờ Quản trị viên duyệt, chưa thể lập hoặc quản lý kinh phí',
      });
    }
    if (deTai.trangThai === 'BI_TU_CHOI' || deTai.trangThai === 'DA_HUY') {
      throw new BadRequestException({
        statusCode: 400,
        code: 'DE_TAI_KHONG_HIEU_LUC',
        message: 'Đề tài đã bị từ chối hoặc đã hủy, không thể lập kinh phí',
      });
    }
  }

  /** GET /de-tai/:id/kinh-phi */
  async xemKinhPhi(
    maDeTai: number,
    user: CurrentUserPayload,
    auth?: string,
  ) {
    const deTai = await this.timDeTai(maDeTai);
    this.kiemTraTrangThaiDeTaiChoKinhPhi(deTai);
    const nhomSV = await this.kiemTraQuyenXem(deTai, user, auth);
    const truongNhom =
      nhomSV.find((s) => s.vaiTroNhom === 'TRUONG_NHOM') ?? nhomSV[0] ?? null;

    const kp = await this.kinhPhiRepo.findOne({
      where: { maDeTai },
      relations: { mucChis: true },
      order: { mucChis: { maMucChi: 'ASC' } },
    });

    if (!kp) {
      return {
        chuaLap: true,
        maDeTai: deTai.maDeTai,
        tenDeTai: deTai.tenDeTai,
        maGV: deTai.maGV,
        giangVienHuongDan: deTai.giangVienHuongDan,
        dinhMucToiDa: this.defaultMaxBudget,
        tongDuToan: 0,
        soTienDaCap: 0,
        maSVDaiDien: truongNhom?.maSV ?? null,
        tenSVDaiDien: truongNhom?.hoTen ?? null,
        trangThai: 'CHUA_DUYET',
        ghiChu: null,
        mucChis: [],
        nhomSinhVien: nhomSV,
        goiYDonGiaNgayCong: { min: 100_000, max: 200_000, macDinh: 150_000 },
      };
    }

    const tongNgayCong = (kp.mucChis ?? [])
      .filter((m) => m.nhomChi === 'NGAY_CONG')
      .reduce((acc, m) => acc + Number(m.soLuong || 0), 0);

    return {
      chuaLap: false,
      ...kp,
      maSVDaiDien: kp.maSVDaiDien ?? truongNhom?.maSV ?? null,
      tenSVDaiDien: kp.tenSVDaiDien ?? truongNhom?.hoTen ?? null,
      tenDeTai: deTai.tenDeTai,
      maGV: deTai.maGV,
      giangVienHuongDan: deTai.giangVienHuongDan,
      tongNgayCong: Math.round(tongNgayCong * 100) / 100,
      tyLeSuDungDinhMuc:
        kp.dinhMucToiDa > 0
          ? Math.round((kp.tongDuToan / kp.dinhMucToiDa) * 1000) / 10
          : 0,
      mucChis: (kp.mucChis ?? []).sort((a, b) => a.maMucChi - b.maMucChi),
      nhomSinhVien: nhomSV,
      goiYDonGiaNgayCong: { min: 100_000, max: 200_000, macDinh: 150_000 },
    };
  }

  /** PUT /de-tai/:id/kinh-phi */
  async luuDuToan(
    maDeTai: number,
    dto: UpsertKinhPhiDto,
    user: CurrentUserPayload,
    auth?: string,
  ) {
    const deTai = await this.timDeTai(maDeTai);
    this.kiemTraTrangThaiDeTaiChoKinhPhi(deTai);
    this.kiemTraQuyenSua(deTai, user);

    const existing = await this.kinhPhiRepo.findOneBy({ maDeTai });
    if (
      existing &&
      existing.trangThai === 'DA_QUYET_TOAN' &&
      user.role !== 'QTV'
    ) {
      throw new ConflictException({
        statusCode: 409,
        code: 'KINH_PHI_DA_QUYET_TOAN',
        message: 'Kinh phí đề tài đã quyết toán, không thể chỉnh sửa dự toán',
      });
    }

    const dinhMucToiDa =
      user.role === 'QTV' && dto.dinhMucToiDa
        ? dto.dinhMucToiDa
        : (existing?.dinhMucToiDa ?? this.defaultMaxBudget);

    const chuanHoaMuc = dto.mucChis.map((m) => {
      const nhomChi = m.nhomChi.trim().toUpperCase();
      const soLuong = Number(m.soLuong);
      const donGia = Math.round(Number(m.donGia));
      if (nhomChi === 'NGAY_CONG' && (donGia < 50_000 || donGia > 500_000)) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'DON_GIA_NGAY_CONG_KHONG_HOP_LE',
          message:
            'Đơn giá ngày công nên nằm trong khoảng 50.000 – 500.000 VNĐ/ngày (chuẩn trường: 100.000 – 200.000 VNĐ/ngày)',
        });
      }
      const thanhTien = Math.round(soLuong * donGia);
      return {
        nhomChi,
        noiDung: m.noiDung.trim(),
        nguoiThucHien: m.nguoiThucHien?.trim() || null,
        soLuong,
        donViTinh:
          m.donViTinh?.trim() ||
          (nhomChi === 'NGAY_CONG' ? 'Ngày công' : 'Mục'),
        donGia,
        thanhTien,
        ghiChu: m.ghiChu?.trim() || null,
      };
    });

    const tongDuToan = chuanHoaMuc.reduce((s, x) => s + x.thanhTien, 0);
    if (tongDuToan > dinhMucToiDa) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VUOT_DINH_MUC_KINH_PHI',
        message: `Tổng dự toán (${tongDuToan.toLocaleString('vi-VN')} đ) vượt định mức tối đa (${dinhMucToiDa.toLocaleString('vi-VN')} đ)`,
      });
    }

    // Tự tìm trưởng nhóm đại diện nhận kinh phí nếu chưa truyền tay
    let maSVDaiDien = dto.maSVDaiDien?.trim() || existing?.maSVDaiDien || null;
    let tenSVDaiDien = dto.tenSVDaiDien?.trim() || existing?.tenSVDaiDien || null;
    const nhomSV = await this.layNhomSinhVien(maDeTai, auth);
    if (maSVDaiDien) {
      const found = nhomSV.find(
        (s) => this.chuanHoaMa(s.maSV) === this.chuanHoaMa(maSVDaiDien),
      );
      if (found?.hoTen && !tenSVDaiDien) tenSVDaiDien = found.hoTen;
    } else if (nhomSV.length > 0) {
      const lead =
        nhomSV.find((s) => s.vaiTroNhom === 'TRUONG_NHOM') ?? nhomSV[0];
      maSVDaiDien = lead.maSV;
      tenSVDaiDien = lead.hoTen ?? null;
    }

    await this.dataSource.transaction(async (manager) => {
      let kp = await manager.findOneBy(KinhPhiDeTai, { maDeTai });
      if (!kp) {
        kp = manager.create(KinhPhiDeTai, {
          maDeTai,
          dinhMucToiDa,
          tongDuToan,
          soTienDaCap: 0,
          maSVDaiDien,
          tenSVDaiDien,
          trangThai: 'CHUA_DUYET',
          ghiChu: dto.ghiChu?.trim() || null,
        });
      } else {
        kp.dinhMucToiDa = dinhMucToiDa;
        kp.tongDuToan = tongDuToan;
        kp.maSVDaiDien = maSVDaiDien;
        kp.tenSVDaiDien = tenSVDaiDien;
        if (dto.ghiChu !== undefined) kp.ghiChu = dto.ghiChu?.trim() || null;
        if (kp.soTienDaCap > tongDuToan) kp.soTienDaCap = tongDuToan;
      }
      const savedKp = await manager.save(KinhPhiDeTai, kp);

      await manager.delete(MucChiKinhPhi, { maKinhPhi: savedKp.maKinhPhi });
      const rows = chuanHoaMuc.map((m) =>
        manager.create(MucChiKinhPhi, {
          maKinhPhi: savedKp.maKinhPhi,
          ...m,
        }),
      );
      await manager.save(MucChiKinhPhi, rows);
    });

    return this.xemKinhPhi(maDeTai, user, auth);
  }

  /** PATCH /de-tai/:id/kinh-phi/trang-thai (QTV duyệt dự toán / tạm ứng / quyết toán) */
  async chuyenTrangThai(
    maDeTai: number,
    dto: ChuyenTrangThaiKinhPhiDto,
    user: CurrentUserPayload,
    auth?: string,
  ) {
    if (user.role !== 'QTV') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Chỉ quản trị viên mới được duyệt/tạm ứng/quyết toán kinh phí',
      });
    }
    const deTai = await this.timDeTai(maDeTai);
    this.kiemTraTrangThaiDeTaiChoKinhPhi(deTai);
    const kp = await this.kinhPhiRepo.findOneBy({ maDeTai });
    if (!kp) {
      throw new NotFoundException(
        `Đề tài #${maDeTai} chưa lập dự toán kinh phí`,
      );
    }

    const next = dto.trangThai;
    const now = new Date();
    const actor = user.maDinhDanh || user.username;

    if (next === 'DA_DUYET_DU_TOAN') {
      kp.trangThai = next;
      kp.nguoiDuyet = actor;
      kp.ngayDuyet = now;
    } else if (next === 'DA_TAM_UNG') {
      const tamUng =
        dto.soTienDaCap !== undefined
          ? dto.soTienDaCap
          : Math.round(kp.tongDuToan * 0.5);
      if (tamUng < 0 || tamUng > kp.tongDuToan) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'SO_TIEN_KHONG_HOP_LE',
          message: 'Số tiền tạm ứng không được vượt quá tổng dự toán',
        });
      }
      kp.trangThai = next;
      kp.soTienDaCap = tamUng;
      if (!kp.nguoiDuyet) kp.nguoiDuyet = actor;
      if (!kp.ngayDuyet) kp.ngayDuyet = now;
      kp.ngayTamUng = now;
    } else if (next === 'DA_QUYET_TOAN') {
      const quyetToan =
        dto.soTienDaCap !== undefined ? dto.soTienDaCap : kp.tongDuToan;
      if (quyetToan < 0 || quyetToan > kp.dinhMucToiDa) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'SO_TIEN_KHONG_HOP_LE',
          message: 'Số tiền quyết toán không được vượt quá định mức tối đa',
        });
      }
      kp.trangThai = next;
      kp.soTienDaCap = quyetToan;
      if (!kp.nguoiDuyet) kp.nguoiDuyet = actor;
      if (!kp.ngayDuyet) kp.ngayDuyet = now;
      kp.ngayQuyetToan = now;
    } else {
      kp.trangThai = 'CHUA_DUYET';
      kp.soTienDaCap = 0;
    }

    if (dto.ghiChu !== undefined) {
      kp.ghiChu = dto.ghiChu.trim() || null;
    }

    // Đảm bảo có mã SV trưởng nhóm đại diện nhận kinh phí để gửi thông báo chính xác
    if (!kp.maSVDaiDien) {
      const nhomSV = await this.layNhomSinhVien(maDeTai, auth);
      const lead =
        nhomSV.find((s) => s.vaiTroNhom === 'TRUONG_NHOM') ?? nhomSV[0] ?? null;
      if (lead?.maSV) {
        kp.maSVDaiDien = lead.maSV;
        kp.tenSVDaiDien = lead.hoTen ?? kp.tenSVDaiDien ?? null;
      }
    }

    await this.kinhPhiRepo.save(kp);

    // Phát sự kiện bất đồng bộ EV-18 sang RabbitMQ -> notification-service báo Trưởng nhóm & GVHD
    if (
      this.rabbitmq &&
      ['DA_DUYET_DU_TOAN', 'DA_TAM_UNG', 'DA_QUYET_TOAN'].includes(kp.trangThai)
    ) {
      const envelope = buildEventEnvelope({
        eventType: EVENT_CATALOG.EV_18.eventType,
        producer: 'topic-service',
        data: {
          maDeTai: deTai.maDeTai,
          tenDeTai: deTai.tenDeTai,
          maGV: deTai.maGV,
          maSVDaiDien: kp.maSVDaiDien,
          tenSVDaiDien: kp.tenSVDaiDien,
          trangThai: kp.trangThai,
          tongDuToan: Number(kp.tongDuToan || 0),
          soTienDaCap: Number(kp.soTienDaCap || 0),
          nguoiDuyet: actor,
          ghiChu: kp.ghiChu,
        },
      });
      void this.rabbitmq
        .publish(EVENT_CATALOG.EV_18.routingKey, envelope)
        .catch((err) => {
          this.logger.warn(
            `Phát sự kiện EV_18 (${EVENT_CATALOG.EV_18.routingKey}) thất bại: ${err instanceof Error ? err.message : String(err)}`,
          );
        });

      const auditAction =
        kp.trangThai === 'DA_TAM_UNG'
          ? 'TAM_UNG_KINH_PHI'
          : kp.trangThai === 'DA_QUYET_TOAN'
            ? 'QUYET_TOAN_KINH_PHI'
            : 'DUYET_DU_TOAN_KINH_PHI';
      const auditEnvelope = buildEventEnvelope({
        eventType: EVENT_CATALOG.EV_11.eventType,
        producer: 'topic-service',
        data: {
          nguoiThucHien: actor,
          vaiTro: user.role,
          hanhDong: auditAction,
          doiTuong: `KinhPhiDeTai:${deTai.maDeTai}`,
          ketQua: 'THANH_CONG',
        },
      });
      void this.rabbitmq
        .publish(EVENT_CATALOG.EV_11.routingKey, auditEnvelope)
        .catch(() => undefined);
    }

    return this.xemKinhPhi(maDeTai, user, auth);
  }

  /** GET /de-tai/kinh-phi/tong-hop */
  async tongHopKinhPhi(user: CurrentUserPayload) {
    let allowedTopicIds: number[] | null = null;
    if (user.role === 'GV') {
      const myGV = this.chuanHoaMa(user.maDinhDanh);
      const myTopics = await this.deTaiRepo.find({
        where: { maGV: myGV, daXoa: false },
        select: { maDeTai: true },
      });
      allowedTopicIds = myTopics.map((t) => t.maDeTai);
      if (allowedTopicIds.length === 0) {
        return {
          soDeTaiCoKinhPhi: 0,
          tongDuToan: 0,
          tongDaCap: 0,
          byDeTai: {},
        };
      }
    }

    const list = allowedTopicIds
      ? await this.kinhPhiRepo.findBy({ maDeTai: In(allowedTopicIds) })
      : await this.kinhPhiRepo.find();

    let tongDuToan = 0;
    let tongDaCap = 0;
    const byDeTai: Record<
      string,
      {
        maKinhPhi: number;
        dinhMucToiDa: number;
        tongDuToan: number;
        soTienDaCap: number;
        trangThai: string;
        maSVDaiDien: string | null;
        tenSVDaiDien: string | null;
      }
    > = {};

    for (const kp of list) {
      tongDuToan += Number(kp.tongDuToan || 0);
      tongDaCap += Number(kp.soTienDaCap || 0);
      byDeTai[String(kp.maDeTai)] = {
        maKinhPhi: kp.maKinhPhi,
        dinhMucToiDa: kp.dinhMucToiDa,
        tongDuToan: kp.tongDuToan,
        soTienDaCap: kp.soTienDaCap,
        trangThai: kp.trangThai,
        maSVDaiDien: kp.maSVDaiDien,
        tenSVDaiDien: kp.tenSVDaiDien,
      };
    }

    return {
      soDeTaiCoKinhPhi: list.length,
      tongDuToan,
      tongDaCap,
      byDeTai,
    };
  }
}
