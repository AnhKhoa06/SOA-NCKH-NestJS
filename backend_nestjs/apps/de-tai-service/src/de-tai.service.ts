import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import type { CurrentUserPayload } from '@app/common';
import {
  buildEventEnvelope,
  EVENT_CATALOG,
  QUEUES,
  RabbitMqService,
} from '@app/events';
import { DeTai } from './de-tai.entity';
import { DotDeTai } from './dot-de-tai.entity';
import { HoSoDeTai } from './ho-so-de-tai.entity';
import { ChuyenTrangThaiDto } from './dto/chuyen-trang-thai.dto';
import { CreateDeTaiDto } from './dto/create-de-tai.dto';
import { QueryDeTaiDto } from './dto/query-de-tai.dto';
import { UpdateDeTaiDto } from './dto/update-de-tai.dto';

interface AcademicGiangVien {
  maGV?: string;
  MaGV?: string;
  hoTen?: string;
  HoTen?: string;
  trangThai?: string;
}

interface AcademicNganh {
  maNganh?: string;
  MaNganh?: string;
  tenNganh?: string;
  trangThai?: string;
}

interface RegistrationPage {
  data?: unknown[];
  total?: number;
}

const TRANG_THAI_DA_DUYET = [
  'DANG_MO',
  'DA_DONG',
  'DANG_THUC_HIEN',
  'CHO_NGHIEM_THU',
  'DA_NGHIEM_THU',
];

const EVENT_ROUTING_KEYS: Record<string, string> = Object.values(
  EVENT_CATALOG,
).reduce<Record<string, string>>((acc, item) => {
  acc[item.eventType] = item.routingKey;
  return acc;
}, {});

@Injectable()
export class DeTaiService implements OnModuleInit {
  private readonly logger = new Logger(DeTaiService.name);
  private readonly academicUrl: string;
  private readonly registrationUrl: string;
  private readonly topicMaxPerGv: number;

  constructor(
    @InjectRepository(DeTai)
    private readonly deTaiRepository: Repository<DeTai>,
    @InjectRepository(DotDeTai)
    private readonly dotRepository: Repository<DotDeTai>,
    @InjectRepository(HoSoDeTai)
    private readonly hoSoRepository: Repository<HoSoDeTai>,
    config: ConfigService,
    @Optional()
    private readonly rabbitmq?: RabbitMqService,
  ) {
    this.academicUrl = config.get<string>('ACADEMIC_URL', 'http://localhost:3001');
    this.registrationUrl = config.get<string>('REGISTRATION_URL', 'http://localhost:3003');
    this.topicMaxPerGv = Number(config.get('TOPIC_MAX_PER_GV', 5));
  }

  async onModuleInit(): Promise<void> {
    if (!this.rabbitmq) return;
    try {
      await this.rabbitmq.consume(
        QUEUES.TOPIC,
        [EVENT_CATALOG.EV_13.routingKey],
        async (envelope) => {
          if (envelope.eventType !== EVENT_CATALOG.EV_13.eventType) return;
          const maDeTai = Number(envelope.data?.maDeTai);
          const mucTrung = String(envelope.data?.mucTrung ?? '').trim().toUpperCase();
          const diemRaw = envelope.data?.diemCaoNhat;
          if (!Number.isInteger(maDeTai) || maDeTai <= 0) return;
          if (!['THAP', 'TRUNG_BINH', 'CAO'].includes(mucTrung)) return;

          const diemMax =
            diemRaw !== undefined && diemRaw !== null && Number.isFinite(Number(diemRaw))
              ? Math.round(Number(diemRaw) * 1000) / 1000
              : null;

          await this.deTaiRepository.update(
            { maDeTai },
            { mucTrung, diemTuongDongMax: diemMax },
          );
          this.logger.log(
            `Đã cập nhật kết quả kiểm tra trùng AI cho đề tài #${maDeTai}: ${mucTrung} (${diemMax ?? 'N/A'})`,
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Không thể đăng ký nghe ${QUEUES.TOPIC} (EV-13): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private chuanHoaMa(ma?: string | null): string {
    return (ma ?? '').trim().toUpperCase();
  }

  /** Gọi GET tới dịch vụ khác với timeout 3 giây và chuyển tiếp Authorization */
  private async goiDichVuGet<T>(
    baseUrl: string,
    path: string,
    tenDichVu: string,
    notFoundCode: string,
    notFoundMsg: string,
    auth?: string,
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        headers: auth ? { Authorization: auth } : {},
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'DICH_VU_KHONG_PHAN_HOI',
        message: `${tenDichVu} không phản hồi`,
      });
    }

    if (res.status === 404) {
      throw new NotFoundException({
        statusCode: 404,
        code: notFoundCode,
        message: notFoundMsg,
      });
    }
    if (!res.ok) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'DICH_VU_KHONG_PHAN_HOI',
        message: `${tenDichVu} trả về lỗi`,
      });
    }

    return (await res.json()) as T;
  }

  /** Xác minh giảng viên tồn tại và đang hoạt động ở Academic */
  private async xacMinhGiangVien(
    maGV: string,
    auth?: string,
  ): Promise<{ maGV: string; hoTen: string }> {
    const code = this.chuanHoaMa(maGV);
    if (!code) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'THIEU_MA_GV',
        message: 'Phải chọn mã giảng viên hướng dẫn hợp lệ',
      });
    }

    const gv = await this.goiDichVuGet<AcademicGiangVien>(
      this.academicUrl,
      `/giang-vien/${encodeURIComponent(code)}`,
      'Dịch vụ học vụ',
      'KHONG_TIM_THAY_GV',
      `Không tìm thấy giảng viên có mã ${code}`,
      auth,
    );

    if (gv.trangThai === 'NGUNG_HOAT_DONG') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'GIANG_VIEN_NGUNG_HOAT_DONG',
        message: 'Giảng viên đã ngừng hoạt động, không thể thao tác đề tài',
      });
    }

    return {
      maGV: this.chuanHoaMa(gv.maGV ?? gv.MaGV ?? code),
      hoTen: (gv.hoTen ?? gv.HoTen ?? code).trim(),
    };
  }

  /** Xác minh ngành tồn tại và đang hoạt động ở Academic */
  private async xacMinhNganh(
    maNganh: string,
    auth?: string,
  ): Promise<{ maNganh: string }> {
    const code = this.chuanHoaMa(maNganh);
    if (!code) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'THIEU_MA_NGANH',
        message: 'Phải chọn mã ngành hợp lệ',
      });
    }

    const nganh = await this.goiDichVuGet<AcademicNganh>(
      this.academicUrl,
      `/nganh/${encodeURIComponent(code)}`,
      'Dịch vụ học vụ',
      'KHONG_TIM_THAY_NGANH',
      `Không tìm thấy ngành có mã ${code}`,
      auth,
    );

    if (nganh.trangThai && nganh.trangThai !== 'HOAT_DONG') {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY_NGANH',
        message: `Ngành ${code} không còn hoạt động`,
      });
    }

    return { maNganh: this.chuanHoaMa(nganh.maNganh ?? nganh.MaNganh ?? code) };
  }

  /** Kiểm tra đợt đề tài tồn tại, đang mở và còn trong hạn đăng ký (BR-18) */
  private async kiemTraDotDeTai(maDot: number): Promise<DotDeTai> {
    const dot = await this.dotRepository.findOneBy({ maDot });
    if (!dot) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY_DOT',
        message: `Không tìm thấy đợt đề tài ${maDot}`,
      });
    }

    const bayGio = Date.now();
    const mo = new Date(dot.ngayMoDangKy).getTime();
    const dong = new Date(dot.ngayDongDangKy).getTime();
    if (dot.trangThai !== 'DANG_MO' || bayGio < mo || bayGio > dong) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'NGOAI_HAN',
        message: 'Đợt đề tài chưa mở hoặc đã hết hạn đăng ký',
      });
    }

    return dot;
  }

  /** Kiểm tra giới hạn số đề tài còn hiệu lực của giảng viên trong đợt (P-14) */
  private async kiemTraGioiHanDeTai(
    maGV: string,
    maDot: number,
    boQuaMaDeTai?: number,
  ): Promise<void> {
    const where: Record<string, any> = {
      maGV,
      maDot,
      daXoa: false,
      trangThai: Not(In(['BI_TU_CHOI', 'DA_HUY'])),
    };
    if (boQuaMaDeTai !== undefined) {
      where.maDeTai = Not(boQuaMaDeTai);
    }

    const soDeTai = await this.deTaiRepository.count({ where });
    if (soDeTai >= this.topicMaxPerGv) {
      throw new ConflictException({
        statusCode: 409,
        code: 'VUOT_SO_DE_TAI',
        message: `Giảng viên đã đạt tối đa ${this.topicMaxPerGv} đề tài trong đợt`,
      });
    }
  }

  /** BR-07: chỉ sửa/xóa khi đề tài không còn đăng ký CHO_DUYET hoặc DA_DUYET */
  private async kiemTraKhongConDangKyHieuLuc(
    maDeTai: number,
    soDaDuyet: number,
    auth?: string,
  ): Promise<void> {
    if (soDaDuyet > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'CO_DANG_KY_HIEU_LUC',
        message: 'Không thể sửa hoặc xóa đề tài đã có đăng ký còn hiệu lực',
      });
    }

    const [choDuyet, daDuyet] = await Promise.all([
      this.goiDichVuGet<RegistrationPage>(
        this.registrationUrl,
        `/dang-ky?maDeTai=${maDeTai}&trangThai=CHO_DUYET&size=1`,
        'Dịch vụ đăng ký',
        'KHONG_TIM_THAY_DANG_KY',
        'Không tìm thấy thông tin đăng ký',
        auth,
      ),
      this.goiDichVuGet<RegistrationPage>(
        this.registrationUrl,
        `/dang-ky?maDeTai=${maDeTai}&trangThai=DA_DUYET&size=1`,
        'Dịch vụ đăng ký',
        'KHONG_TIM_THAY_DANG_KY',
        'Không tìm thấy thông tin đăng ký',
        auth,
      ),
    ]);

    const soCho = choDuyet.total ?? choDuyet.data?.length ?? 0;
    const soDuyet = daDuyet.total ?? daDuyet.data?.length ?? 0;
    if (soCho > 0 || soDuyet > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'CO_DANG_KY_HIEU_LUC',
        message: 'Không thể sửa hoặc xóa đề tài đang có sinh viên đăng ký',
      });
    }
  }

  /** Phát sự kiện qua RabbitMQ (`datn.events`); lỗi kênh sự kiện không bao giờ chặn thao tác chính (D6) */
  private phatSuKien(eventType: string, payload: Record<string, unknown>): void {
    if (!this.rabbitmq) return;
    const routingKey = EVENT_ROUTING_KEYS[eventType];
    if (!routingKey) return;
    const envelope = buildEventEnvelope({
      eventType,
      producer: 'topic-service',
      data: payload,
    });
    void this.rabbitmq.publish(routingKey, envelope).catch((err) => {
      this.logger.warn(
        `Phát sự kiện ${eventType} (${routingKey}) thất bại: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }

  private kiemTraQuyenSoHuu(deTai: DeTai, user: CurrentUserPayload) {
    if (user.role === 'QTV') return;
    const myGV = this.chuanHoaMa(user.maDinhDanh);
    if (!myGV || this.chuanHoaMa(deTai.maGV) !== myGV) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Bạn chỉ được thao tác trên đề tài do mình hướng dẫn',
      });
    }
  }

  /** FR-06: Đề xuất đề tài mới; maGV lấy từ token nếu là GV */
  async createDeTai(
    dto: CreateDeTaiDto,
    user: CurrentUserPayload,
    auth?: string,
  ): Promise<DeTai> {
    const targetMaGV =
      user.role === 'GV'
        ? this.chuanHoaMa(user.maDinhDanh)
        : this.chuanHoaMa(dto.maGV);

    if (user.role === 'GV' && !targetMaGV) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Tài khoản giảng viên chưa gắn mã giảng viên',
      });
    }

    const gv = await this.xacMinhGiangVien(targetMaGV, auth);
    const nganh = await this.xacMinhNganh(dto.maNganh, auth);
    const dot = await this.kiemTraDotDeTai(dto.maDot);
    await this.kiemTraGioiHanDeTai(gv.maGV, dot.maDot);

    const newDeTai = this.deTaiRepository.create({
      tenDeTai: dto.tenDeTai.trim(),
      moTa: dto.moTa?.trim() || null,
      tuKhoa: dto.tuKhoa?.trim() || null,
      maGV: gv.maGV,
      giangVienHuongDan: gv.hoTen,
      maNganh: nganh.maNganh,
      maDot: dot.maDot,
      gpaYeuCau: dto.gpaYeuCau ?? 0,
      chiTieu: dto.chiTieu ?? dto.soLuongToiDa ?? 1,
      trangThai: 'CHO_DUYET',
      soDaDuyet: 0,
      mucTrung: 'CHUA_KIEM_TRA',
      daXoa: false,
    });

    const saved = await this.deTaiRepository.save(newDeTai);
    this.phatSuKien('DeTaiDuocDeXuat', { maDeTai: saved.maDeTai, maGV: saved.maGV });
    this.phatSuKien('DeTaiCanKiemTraTrung', {
      maDeTai: saved.maDeTai,
      tenDeTai: saved.tenDeTai,
      moTa: saved.moTa,
      tuKhoa: saved.tuKhoa,
      maNganh: saved.maNganh,
      maGV: saved.maGV,
      trangThai: saved.trangThai,
    });
    return saved;
  }

  private dinhDangDeTai(deTai: DeTai, dot?: DotDeTai | null) {
    return {
      ...deTai,
      soChoConLai: Math.max(0, Number(deTai.chiTieu) - Number(deTai.soDaDuyet ?? 0)),
      ngayMoDangKy: dot?.ngayMoDangKy ? new Date(dot.ngayMoDangKy).toISOString() : null,
      ngayDongDangKy: dot?.ngayDongDangKy ? new Date(dot.ngayDongDangKy).toISOString() : null,
    };
  }

  /** FR-09 (A5): Tra cứu danh sách đề tài có lọc, phân trang và lọc theo vai trò */
  async getAllDeTai(query: QueryDeTaiDto, user: CurrentUserPayload) {
    const page = Math.max(1, Number(query.page ?? 1));
    const size = Math.min(100, Math.max(1, Number(query.size ?? 20)));

    const qb = this.deTaiRepository
      .createQueryBuilder('dt')
      .where('dt.daXoa = :daXoa', { daXoa: false });

    if (user.role === 'SV') {
      qb.andWhere('dt.trangThai = :svTrangThai', { svTrangThai: 'DANG_MO' });
    } else if (user.role === 'GV') {
      const myGV = this.chuanHoaMa(user.maDinhDanh);
      if (myGV) {
        qb.andWhere('(dt.maGV = :myGV OR dt.trangThai = :gvMo)', {
          myGV,
          gvMo: 'DANG_MO',
        });
      } else {
        qb.andWhere('dt.trangThai = :gvMo', { gvMo: 'DANG_MO' });
      }
    }

    const kw = (query.q ?? query.tuKhoa ?? '').trim();
    if (kw) {
      qb.andWhere('(dt.tenDeTai LIKE :kw OR dt.moTa LIKE :kw OR dt.tuKhoa LIKE :kw)', {
        kw: `%${kw}%`,
      });
    }
    if (query.maNganh) {
      qb.andWhere('dt.maNganh = :maNganh', { maNganh: this.chuanHoaMa(query.maNganh) });
    }
    if (query.maGV) {
      qb.andWhere('dt.maGV = :filterMaGV', { filterMaGV: this.chuanHoaMa(query.maGV) });
    }
    if (query.trangThai) {
      qb.andWhere('dt.trangThai = :filterTrangThai', {
        filterTrangThai: query.trangThai.trim().toUpperCase(),
      });
    }
    if (query.maDot !== undefined) {
      qb.andWhere('dt.maDot = :maDot', { maDot: query.maDot });
    }

    const [rows, total] = await qb
      .orderBy('dt.maDeTai', 'DESC')
      .skip((page - 1) * size)
      .take(size)
      .getManyAndCount();

    const maDots = [
      ...new Set(rows.map((r) => r.maDot).filter((x): x is number => x !== null && x !== undefined)),
    ];
    const dots = maDots.length ? await this.dotRepository.findBy({ maDot: In(maDots) }) : [];
    const dotMap = new Map(dots.map((d) => [d.maDot, d]));

    return {
      data: rows.map((r) => this.dinhDangDeTai(r, r.maDot ? dotMap.get(r.maDot) : null)),
      page,
      size,
      total,
      totalPages: Math.ceil(total / size),
    };
  }

  /** FR-09 (A5) & A0: Lấy 1 đề tài kèm mốc đợt, số chỗ còn lại và lọc theo vai trò */
  async findOneForUser(id: number, user: CurrentUserPayload) {
    const deTai = await this.findOne(id);
    if (user.role === 'SV' && deTai.trangThai !== 'DANG_MO') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Sinh viên chỉ được xem đề tài đang mở',
      });
    }
    if (user.role === 'GV') {
      const myGV = this.chuanHoaMa(user.maDinhDanh);
      if (deTai.trangThai !== 'DANG_MO' && (!myGV || this.chuanHoaMa(deTai.maGV) !== myGV)) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'KHONG_DU_QUYEN',
          message: 'Bạn chỉ được xem đề tài đang mở hoặc đề tài của mình',
        });
      }
    }

    const dot = deTai.maDot ? await this.dotRepository.findOneBy({ maDot: deTai.maDot }) : null;
    return this.dinhDangDeTai(deTai, dot);
  }

  // Lấy 1 đề tài theo mã (dùng nội bộ)
  async findOne(id: number): Promise<DeTai> {
    const deTai = await this.deTaiRepository.findOneBy({ maDeTai: id, daXoa: false });
    if (!deTai) {
      throw new NotFoundException(`Không tìm thấy đề tài với ID: ${id}`);
    }
    return deTai;
  }

  /**
   * FR-07 (A3): Sửa đề tài.
   * - GV chỉ sửa đề tài của mình (403); QTV sửa mọi đề tài.
   * - Chặn nếu còn đăng ký CHO_DUYET hoặc DA_DUYET (409, BR-07).
   * - Sửa tên, ngành, GPA yêu cầu hoặc chỉ tiêu của đề tài đã duyệt -> về CHO_DUYET.
   */
  async update(
    id: number,
    data: UpdateDeTaiDto,
    user: CurrentUserPayload,
    auth?: string,
  ): Promise<DeTai> {
    const deTai = await this.findOne(id);
    this.kiemTraQuyenSoHuu(deTai, user);
    await this.kiemTraKhongConDangKyHieuLuc(deTai.maDeTai, deTai.soDaDuyet, auth);

    let nextMaGV = deTai.maGV;
    let nextTenGV = deTai.giangVienHuongDan;
    if (user.role === 'QTV' && data.maGV !== undefined) {
      const gv = await this.xacMinhGiangVien(data.maGV, auth);
      nextMaGV = gv.maGV;
      nextTenGV = gv.hoTen;
    }

    let nextMaNganh = deTai.maNganh;
    if (data.maNganh !== undefined) {
      const nganh = await this.xacMinhNganh(data.maNganh, auth);
      nextMaNganh = nganh.maNganh;
    }

    let nextMaDot = deTai.maDot;
    if (data.maDot !== undefined && data.maDot !== deTai.maDot) {
      const dot = await this.kiemTraDotDeTai(data.maDot);
      nextMaDot = dot.maDot;
    }

    if (nextMaGV && nextMaDot !== null && (nextMaGV !== deTai.maGV || nextMaDot !== deTai.maDot)) {
      await this.kiemTraGioiHanDeTai(nextMaGV, nextMaDot, deTai.maDeTai);
    }

    const nextTen = data.tenDeTai !== undefined ? data.tenDeTai.trim() : deTai.tenDeTai;
    const nextGpa = data.gpaYeuCau !== undefined ? Number(data.gpaYeuCau) : Number(deTai.gpaYeuCau);
    const nextChiTieu = data.chiTieu ?? data.soLuongToiDa ?? deTai.chiTieu;

    const suaThongTinChinh =
      nextTen !== deTai.tenDeTai ||
      nextMaNganh !== deTai.maNganh ||
      nextGpa !== Number(deTai.gpaYeuCau) ||
      nextChiTieu !== deTai.chiTieu;

    if (TRANG_THAI_DA_DUYET.includes(deTai.trangThai) && suaThongTinChinh) {
      deTai.trangThai = 'CHO_DUYET';
      deTai.lyDoTuChoi = null;
    }

    deTai.tenDeTai = nextTen;
    if (data.moTa !== undefined) deTai.moTa = data.moTa.trim() || null;
    if (data.tuKhoa !== undefined) deTai.tuKhoa = data.tuKhoa.trim() || null;
    deTai.maGV = nextMaGV;
    deTai.giangVienHuongDan = nextTenGV;
    deTai.maNganh = nextMaNganh;
    deTai.maDot = nextMaDot;
    deTai.gpaYeuCau = nextGpa;
    deTai.chiTieu = nextChiTieu;

    const saved = await this.deTaiRepository.save(deTai);
    this.phatSuKien('DeTaiCapNhat', { maDeTai: saved.maDeTai, trangThai: saved.trangThai });
    return saved;
  }

  /** FR-07 (A3): Xóa mềm đề tài (BR-09) khi không còn đăng ký còn hiệu lực (BR-07) */
  async remove(
    id: number,
    user: CurrentUserPayload,
    auth?: string,
  ): Promise<{ message: string }> {
    const deTai = await this.findOne(id);
    this.kiemTraQuyenSoHuu(deTai, user);
    await this.kiemTraKhongConDangKyHieuLuc(deTai.maDeTai, deTai.soDaDuyet, auth);

    deTai.daXoa = true;
    deTai.trangThai = 'DA_HUY';
    await this.deTaiRepository.save(deTai);
    this.phatSuKien('DeTaiCapNhat', { maDeTai: deTai.maDeTai, trangThai: deTai.trangThai });

    return { message: `Đã xóa thành công đề tài có ID: ${id}` };
  }

  /** Helper chuyển trạng thái duyệt/từ chối/đóng/mở dùng chung (FR-08) */
  private async chuyenTrangThaiDuyetMo(
    id: number,
    trangThaiChoPhep: string[],
    trangThaiDich: string,
    lyDoTuChoi?: string | null,
  ): Promise<DeTai> {
    const deTai = await this.findOne(id);
    if (!trangThaiChoPhep.includes(deTai.trangThai)) {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: `Không thể chuyển đề tài từ trạng thái ${deTai.trangThai} sang ${trangThaiDich}`,
      });
    }

    deTai.trangThai = trangThaiDich;
    if (lyDoTuChoi !== undefined) {
      deTai.lyDoTuChoi = lyDoTuChoi;
    }
    return await this.deTaiRepository.save(deTai);
  }

  /** Cập nhật mức trùng AI cho đề tài sau khi kiểm tra trực tiếp trên giao diện (D8) */
  async capNhatMucTrung(
    maDeTai: number,
    mucTrung?: string,
    diemTuongDongMax?: number | null,
  ): Promise<DeTai> {
    const deTai = await this.findOne(maDeTai);
    const level = (mucTrung ?? '').trim().toUpperCase();
    if (!['CHUA_KIEM_TRA', 'THAP', 'TRUNG_BINH', 'CAO'].includes(level)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'DU_LIEU_KHONG_HOP_LE',
        message: 'mucTrung phải là CHUA_KIEM_TRA, THAP, TRUNG_BINH hoặc CAO',
      });
    }
    deTai.mucTrung = level;
    deTai.diemTuongDongMax =
      diemTuongDongMax !== undefined &&
      diemTuongDongMax !== null &&
      Number.isFinite(Number(diemTuongDongMax))
        ? Math.round(Number(diemTuongDongMax) * 1000) / 1000
        : null;
    return this.deTaiRepository.save(deTai);
  }

  /** FR-08 (A4): QTV duyệt đề tài (CHO_DUYET -> DANG_MO), phát EV-03 */
  async duyet(id: number): Promise<DeTai> {
    const saved = await this.chuyenTrangThaiDuyetMo(id, ['CHO_DUYET'], 'DANG_MO', null);
    this.phatSuKien('DeTaiDuocDuyet', {
      maDeTai: saved.maDeTai,
      maGV: saved.maGV,
      chiTieu: saved.chiTieu,
    });
    return saved;
  }

  /** FR-08 (A4): QTV từ chối đề tài (CHO_DUYET -> BI_TU_CHOI), bắt buộc lý do (THIEU_LY_DO), phát EV-04 */
  async tuChoi(id: number, lyDo?: string): Promise<DeTai> {
    const lyDoSach = (lyDo ?? '').trim();
    if (!lyDoSach) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'THIEU_LY_DO',
        message: 'Phải nhập lý do từ chối đề tài',
      });
    }

    const saved = await this.chuyenTrangThaiDuyetMo(id, ['CHO_DUYET'], 'BI_TU_CHOI', lyDoSach);
    this.phatSuKien('DeTaiBiTuChoi', {
      maDeTai: saved.maDeTai,
      maGV: saved.maGV,
      lyDo: lyDoSach,
    });
    return saved;
  }

  /** FR-08 (A4): QTV đóng đề tài (DANG_MO -> DA_DONG), giữ các đăng ký đã duyệt (BR-15) */
  async dong(id: number): Promise<DeTai> {
    const saved = await this.chuyenTrangThaiDuyetMo(id, ['DANG_MO'], 'DA_DONG');
    this.phatSuKien('DeTaiCapNhat', { maDeTai: saved.maDeTai, trangThai: saved.trangThai });
    return saved;
  }

  /** FR-08 (A4): QTV mở lại đề tài (DA_DONG -> DANG_MO) */
  async mo(id: number): Promise<DeTai> {
    const saved = await this.chuyenTrangThaiDuyetMo(id, ['DA_DONG'], 'DANG_MO');
    this.phatSuKien('DeTaiCapNhat', { maDeTai: saved.maDeTai, trangThai: saved.trangThai });
    return saved;
  }

  private async luuVaPhatChuyenTrangThai(
    deTai: DeTai,
    trangThaiDich: string,
    nguoiThucHien: string,
    vaiTro?: string,
  ): Promise<DeTai> {
    deTai.trangThai = trangThaiDich;
    const saved = await this.deTaiRepository.save(deTai);
    this.phatSuKien('DeTaiCapNhat', {
      maDeTai: saved.maDeTai,
      trangThai: saved.trangThai,
      chiTieu: saved.chiTieu,
      gpaYeuCau: saved.gpaYeuCau,
      maNganh: saved.maNganh,
    });
    this.phatSuKien('ThaoTacQuanTrong', {
      nguoiThucHien,
      vaiTro: vaiTro ?? null,
      hanhDong: 'CHUYEN_TRANG_THAI_DE_TAI',
      doiTuong: `/de-tai/${saved.maDeTai}`,
      ketQua: 'THANH_CONG',
    });
    return saved;
  }

  private loiTrangThaiKhongHopLe(tu: string, den: string): ConflictException {
    return new ConflictException({
      statusCode: 409,
      code: 'TRANG_THAI_KHONG_HOP_LE',
      message: `Không thể chuyển đề tài từ trạng thái ${tu} sang ${den}`,
    });
  }

  private yeuCauQTV(user: CurrentUserPayload): void {
    if (user.role !== 'QTV') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Chỉ quản trị viên mới được thực hiện chuyển trạng thái này',
      });
    }
  }

  private async kiemTraCoDangKyDaDuyet(
    maDeTai: number,
    soDaDuyet: number,
    auth?: string,
  ): Promise<void> {
    if (soDaDuyet > 0) return;

    const daDuyet = await this.goiDichVuGet<RegistrationPage>(
      this.registrationUrl,
      `/dang-ky?maDeTai=${maDeTai}&trangThai=DA_DUYET&size=1`,
      'Dịch vụ đăng ký',
      'KHONG_TIM_THAY_DANG_KY',
      'Không tìm thấy thông tin đăng ký',
      auth,
    );
    const total = daDuyet.total ?? daDuyet.data?.length ?? 0;
    if (total < 1) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'CHUA_CO_DANG_KY_DUYET',
        message: 'Đề tài chưa có sinh viên nào được duyệt đăng ký',
      });
    }
  }

  /**
   * Hàm dùng chung cho module hội đồng (Khương, FR-29) gọi để kết luận đề tài:
   * CHO_NGHIEM_THU -> DA_NGHIEM_THU hoặc DANG_THUC_HIEN.
   */
  async chuyenTrangThai(
    maDeTai: number,
    trangThaiDich: string,
    nguoiThucHien: string,
  ): Promise<DeTai> {
    const dich = this.chuanHoaMa(trangThaiDich);
    const deTai = await this.findOne(maDeTai);

    if (
      deTai.trangThai !== 'CHO_NGHIEM_THU' ||
      !['DA_NGHIEM_THU', 'DANG_THUC_HIEN'].includes(dich)
    ) {
      throw this.loiTrangThaiKhongHopLe(deTai.trangThai, dich);
    }

    return await this.luuVaPhatChuyenTrangThai(deTai, dich, nguoiThucHien, 'GV');
  }

  /** FR-26 (B2): Chuyển trạng thái nhiều bước qua API PATCH /de-tai/:id/trang-thai */
  async chuyenTrangThaiQuaApi(
    id: number,
    dto: ChuyenTrangThaiDto,
    user: CurrentUserPayload,
    auth?: string,
  ): Promise<DeTai> {
    const dich = this.chuanHoaMa(dto.trangThai);
    const deTai = await this.findOne(id);
    const nguoiThucHien = user.maDinhDanh || user.username;

    if (deTai.trangThai === 'DA_DONG' && dich === 'DANG_THUC_HIEN') {
      this.yeuCauQTV(user);
      await this.kiemTraCoDangKyDaDuyet(deTai.maDeTai, deTai.soDaDuyet, auth);
      const thuyetMinh = await this.hoSoRepository.findOne({
        where: { maDeTai: deTai.maDeTai, loai: 'THUYET_MINH' },
      });
      if (!thuyetMinh) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'HO_SO_THIEU',
          message: 'Thiếu hồ sơ THUYET_MINH để bắt đầu thực hiện đề tài',
        });
      }
      return await this.luuVaPhatChuyenTrangThai(deTai, dich, nguoiThucHien, user.role);
    }

    if (deTai.trangThai === 'DANG_THUC_HIEN' && dich === 'CHO_NGHIEM_THU') {
      this.kiemTraQuyenSoHuu(deTai, user);
      const baoCaoTongKet = await this.hoSoRepository.findOne({
        where: { maDeTai: deTai.maDeTai, loai: 'BAO_CAO_TONG_KET' },
        order: { phienBan: 'DESC' },
      });
      if (!baoCaoTongKet) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'HO_SO_THIEU',
          message: 'Thiếu hồ sơ BAO_CAO_TONG_KET để đề nghị nghiệm thu',
        });
      }
      if (deTai.maDot) {
        const dot = await this.dotRepository.findOneBy({ maDot: deTai.maDot });
        if (dot && new Date(baoCaoTongKet.ngayNop).getTime() > new Date(dot.hanTongKet).getTime()) {
          throw new UnprocessableEntityException({
            statusCode: 422,
            code: 'NGOAI_HAN',
            message: 'Báo cáo tổng kết nộp quá hạn tổng kết của đợt',
          });
        }
      }
      return await this.luuVaPhatChuyenTrangThai(deTai, dich, nguoiThucHien, user.role);
    }

    if (['CHO_DUYET', 'DANG_MO'].includes(deTai.trangThai) && dich === 'DA_HUY') {
      this.yeuCauQTV(user);
      await this.kiemTraKhongConDangKyHieuLuc(deTai.maDeTai, deTai.soDaDuyet, auth);
      return await this.luuVaPhatChuyenTrangThai(deTai, dich, nguoiThucHien, user.role);
    }

    if (deTai.trangThai === 'DANG_THUC_HIEN' && dich === 'DA_HUY') {
      this.yeuCauQTV(user);
      const lyDo = (dto.lyDo ?? '').trim();
      if (!lyDo) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'THIEU_LY_DO',
          message: 'Phải nhập lý do hủy đề tài đang thực hiện',
        });
      }
      deTai.lyDoTuChoi = lyDo;
      return await this.luuVaPhatChuyenTrangThai(deTai, dich, nguoiThucHien, user.role);
    }

    if (
      deTai.trangThai === 'CHO_NGHIEM_THU' &&
      ['DA_NGHIEM_THU', 'DANG_THUC_HIEN'].includes(dich)
    ) {
      this.yeuCauQTV(user);
      return await this.luuVaPhatChuyenTrangThai(deTai, dich, nguoiThucHien, user.role);
    }

    throw this.loiTrangThaiKhongHopLe(deTai.trangThai, dich);
  }
}
