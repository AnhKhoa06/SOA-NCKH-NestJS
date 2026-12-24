import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { CurrentUserPayload } from '@app/common';
import { ResilientHttpClient } from '@app/common';
import { buildEventEnvelope, EVENT_CATALOG, RabbitMqService } from '@app/events';
import { DeTai } from '../de-tai.entity';
import { DeTaiService } from '../de-tai.service';
import { DotDeTai } from '../dot-de-tai.entity';
import { ChamDiemDto } from './dto/cham-diem.dto';
import { ChotHoiDongDto } from './dto/chot-hoi-dong.dto';
import {
  CreateHoiDongDto,
  ThanhVienDto,
  VAI_TRO_HOI_DONG,
} from './dto/create-hoi-dong.dto';
import { QueryHoiDongDto } from './dto/query-hoi-dong.dto';
import { DiemNghiemThu } from './diem-nghiem-thu.entity';
import { HoiDong, KetLuanNghiemThu } from './hoi-dong.entity';
import { ThanhVienHoiDong } from './thanh-vien-hoi-dong.entity';

export interface TieuChiTrongSo {
  ma: string;
  ten: string;
  trongSo: number;
}

interface AcademicGiangVien {
  maGV?: string;
  MaGV?: string;
  hoTen?: string;
  HoTen?: string;
  maKhoa?: string;
  MaKhoa?: string;
  trangThai?: string;
}

interface ConflictDetail {
  maGV: string;
  hoTen?: string;
  maKhoa?: string | null;
  loai: 'GV_HUONG_DAN' | 'CUNG_KHOA';
  lyDo: string;
}

const DEFAULT_CRITERIA: TieuChiTrongSo[] = [
  { ma: 'NOI_DUNG', ten: 'Nội dung', trongSo: 0.2 },
  { ma: 'PHUONG_PHAP', ten: 'Phương pháp', trongSo: 0.2 },
  { ma: 'KET_QUA', ten: 'Kết quả', trongSo: 0.4 },
  { ma: 'BAO_CAO', ten: 'Báo cáo', trongSo: 0.2 },
];

const CRITERIA_LABELS: Record<string, string> = {
  NOI_DUNG: 'Nội dung',
  PHUONG_PHAP: 'Phương pháp',
  KET_QUA: 'Kết quả',
  BAO_CAO: 'Báo cáo',
};

const VALID_ROLES = new Set<string>(VAI_TRO_HOI_DONG);

@Injectable()
export class HoiDongService {
  private readonly logger = new Logger(HoiDongService.name);
  private readonly academicUrl: string;
  private readonly registrationUrl: string;
  private readonly minMembers: number;
  private readonly passScore: number;
  private readonly excludeSameFaculty: boolean;
  private readonly criteria: TieuChiTrongSo[];

  constructor(
    @InjectRepository(HoiDong)
    private readonly repo: Repository<HoiDong>,
    @InjectRepository(ThanhVienHoiDong)
    private readonly tvRepo: Repository<ThanhVienHoiDong>,
    @InjectRepository(DiemNghiemThu)
    private readonly diemRepo: Repository<DiemNghiemThu>,
    @InjectRepository(DeTai)
    private readonly deTaiRepo: Repository<DeTai>,
    @InjectRepository(DotDeTai)
    private readonly dotRepo: Repository<DotDeTai>,
    private readonly deTaiService: DeTaiService,
    private readonly config: ConfigService,
    @Optional() private readonly httpClient?: ResilientHttpClient,
    @Optional() private readonly rabbitmq?: RabbitMqService,
  ) {
    this.academicUrl = config.get<string>(
      'ACADEMIC_URL',
      'http://localhost:3001',
    );
    this.registrationUrl = config.get<string>(
      'REGISTRATION_URL',
      'http://localhost:3003',
    );
    const minCfg = Number(config.get('COUNCIL_MIN_MEMBERS', 3));
    this.minMembers =
      Number.isInteger(minCfg) && minCfg >= 3 ? minCfg : 3;
    const passCfg = Number(config.get('PASS_SCORE', 5.0));
    this.passScore = Number.isFinite(passCfg) && passCfg >= 0 ? passCfg : 5.0;
    this.excludeSameFaculty =
      String(config.get('COUNCIL_EXCLUDE_SAME_FACULTY', 'false')).toLowerCase() === 'true';
    this.criteria = this.parseScoreWeights(
      config.get<string>('SCORE_WEIGHTS'),
    );
  }

  private chuanHoaMa(ma?: string | null): string {
    return (ma ?? '').trim().toUpperCase();
  }

  private round2(val: number): number {
    return Math.round(val * 100) / 100;
  }

  private parseScoreWeights(raw?: string): TieuChiTrongSo[] {
    if (!raw || !raw.trim()) return DEFAULT_CRITERIA;
    const trimmed = raw.trim();

    try {
      if (trimmed.startsWith('{')) {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        const items = Object.entries(parsed)
          .map(([key, value]) => {
            const ma = this.chuanHoaMa(key);
            const trongSo = Number(value);
            return {
              ma,
              ten: CRITERIA_LABELS[ma] ?? ma,
              trongSo,
            };
          })
          .filter((item) => item.ma && Number.isFinite(item.trongSo) && item.trongSo > 0);
        if (items.length > 0) return items;
      } else {
        const items = trimmed
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean)
          .map((part) => {
            const [key, val] = part.split(':').map((s) => s.trim());
            const ma = this.chuanHoaMa(key);
            const trongSo = Number(val);
            return {
              ma,
              ten: CRITERIA_LABELS[ma] ?? ma,
              trongSo,
            };
          })
          .filter((item) => item.ma && Number.isFinite(item.trongSo) && item.trongSo > 0);
        if (items.length > 0) return items;
      }
    } catch {
      this.logger.warn(`SCORE_WEIGHTS không hợp lệ ("${raw}"), dùng cấu hình mặc định`);
    }

    return DEFAULT_CRITERIA;
  }

  private phatSuKien(
    eventType: string,
    routingKey: string,
    data: Record<string, unknown>,
    correlationId?: string | null,
  ): void {
    if (!this.rabbitmq) return;
    const envelope = buildEventEnvelope({
      eventType,
      producer: 'topic-service',
      data,
      correlationId: correlationId ?? null,
    });
    void this.rabbitmq.publish(routingKey, envelope).catch((err) => {
      this.logger.warn(
        `Không thể phát sự kiện ${eventType}: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }

  private phatNhatKy(params: {
    user?: CurrentUserPayload | null;
    hanhDong: string;
    doiTuong: string;
    ketQua?: 'THANH_CONG' | 'THAT_BAI';
    correlationId?: string | null;
  }): void {
    this.phatSuKien(
      EVENT_CATALOG.EV_11.eventType,
      EVENT_CATALOG.EV_11.routingKey,
      {
        nguoiThucHien:
          params.user?.maDinhDanh || params.user?.username || 'SYSTEM',
        vaiTro: params.user?.role || null,
        hanhDong: params.hanhDong,
        doiTuong: params.doiTuong,
        ketQua: params.ketQua ?? 'THANH_CONG',
        diaChiIp: null,
      },
      params.correlationId,
    );
  }

  /** Gọi Academic Service GET /giang-vien/:maGV (chuyển tiếp Authorization & X-Correlation-Id) */
  private async layGiangVienAcademic(
    maGV: string,
    auth?: string,
    correlationId?: string,
  ): Promise<{ maGV: string; hoTen: string; maKhoa: string | null; trangThai: string }> {
    const code = this.chuanHoaMa(maGV);
    const url = `${this.academicUrl}/giang-vien/${encodeURIComponent(code)}`;

    let raw: AcademicGiangVien;
    if (this.httpClient) {
      try {
        raw = await this.httpClient.get<AcademicGiangVien>(url, {
          authorization: auth,
          correlationId,
        });
      } catch (err: any) {
        const status = err?.response?.status;
        if (status === 404) {
          throw new NotFoundException({
            statusCode: 404,
            code: 'KHONG_TIM_THAY_GV',
            message: `Không tìm thấy giảng viên ${code} trong dịch vụ học vụ`,
          });
        }
        if (err instanceof ServiceUnavailableException) throw err;
        throw new ServiceUnavailableException({
          statusCode: 503,
          code: 'DICH_VU_KHONG_PHAN_HOI',
          message: 'Dịch vụ học vụ không phản hồi khi tra cứu giảng viên',
        });
      }
    } else {
      let res: Response;
      try {
        res = await fetch(url, {
          headers: {
            ...(auth ? { Authorization: auth } : {}),
            ...(correlationId ? { 'X-Correlation-Id': correlationId } : {}),
          },
          signal: AbortSignal.timeout(3000),
        });
      } catch {
        throw new ServiceUnavailableException({
          statusCode: 503,
          code: 'DICH_VU_KHONG_PHAN_HOI',
          message: 'Dịch vụ học vụ không phản hồi khi tra cứu giảng viên',
        });
      }
      if (res.status === 404) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'KHONG_TIM_THAY_GV',
          message: `Không tìm thấy giảng viên ${code} trong dịch vụ học vụ`,
        });
      }
      if (!res.ok) {
        throw new ServiceUnavailableException({
          statusCode: 503,
          code: 'DICH_VU_KHONG_PHAN_HOI',
          message: 'Dịch vụ học vụ trả về lỗi khi tra cứu giảng viên',
        });
      }
      raw = (await res.json()) as AcademicGiangVien;
    }

    return {
      maGV: this.chuanHoaMa(raw.maGV ?? raw.MaGV ?? code),
      hoTen: (raw.hoTen ?? raw.HoTen ?? code).trim(),
      maKhoa: this.chuanHoaMa(raw.maKhoa ?? raw.MaKhoa) || null,
      trangThai: (raw.trangThai ?? 'HOAT_DONG').trim().toUpperCase(),
    };
  }

  /** B2: Kiểm tra cơ cấu hội đồng: số lượng >= COUNCIL_MIN_MEMBERS, số lẻ, không trùng GV, đúng 1 Chủ tịch và 1 Thư ký */
  private kiemTraCoCauThanhVien(thanhViens: ThanhVienDto[]): ThanhVienDto[] {
    const normalized = (thanhViens ?? []).map((tv) => ({
      maGV: this.chuanHoaMa(tv.maGV),
      vaiTro: this.chuanHoaMa(tv.vaiTro),
    }));

    if (
      normalized.length < this.minMembers ||
      normalized.length % 2 === 0
    ) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'HOI_DONG_KHONG_HOP_LE',
        message: `Hội đồng phải có tối thiểu ${this.minMembers} thành viên và là số lẻ`,
      });
    }

    const seen = new Set<string>();
    let chuTichCount = 0;
    let thuKyCount = 0;

    for (const tv of normalized) {
      if (!tv.maGV) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'HOI_DONG_KHONG_HOP_LE',
          message: 'Mã giảng viên thành viên không được để trống',
        });
      }
      if (!VALID_ROLES.has(tv.vaiTro)) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'HOI_DONG_KHONG_HOP_LE',
          message: `Vai trò "${tv.vaiTro}" không hợp lệ (CHU_TICH, THU_KY, PHAN_BIEN, UY_VIEN)`,
        });
      }
      if (seen.has(tv.maGV)) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'HOI_DONG_KHONG_HOP_LE',
          message: `Giảng viên ${tv.maGV} bị lặp trong danh sách hội đồng`,
        });
      }
      seen.add(tv.maGV);
      if (tv.vaiTro === 'CHU_TICH') chuTichCount += 1;
      if (tv.vaiTro === 'THU_KY') thuKyCount += 1;
    }

    if (chuTichCount !== 1 || thuKyCount !== 1) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'HOI_DONG_KHONG_HOP_LE',
        message: 'Hội đồng phải có đúng 1 Chủ tịch (CHU_TICH) và 1 Thư ký (THU_KY)',
      });
    }

    return normalized;
  }

  /** B2 + B3: Kiểm tra đề tài CHO_NGHIEM_THU và xung đột lợi ích (BR-20) */
  private async kiemTraDeTaiVaXungDot(
    dto: CreateHoiDongDto,
    auth?: string,
    correlationId?: string,
  ): Promise<{
    deTai: DeTai;
    thanhViens: ThanhVienDto[];
    lyDoNgoaiLe: string | null;
    coNgoaiLeCungKhoa: boolean;
  }> {
    const deTai = await this.deTaiRepo.findOne({
      where: { maDeTai: dto.maDeTai, daXoa: false },
    });
    if (!deTai) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY',
        message: `Không tìm thấy đề tài #${dto.maDeTai}`,
      });
    }

    if (deTai.trangThai !== 'CHO_NGHIEM_THU') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: `Chỉ được lập hội đồng cho đề tài ở trạng thái CHO_NGHIEM_THU (hiện tại: ${deTai.trangThai})`,
      });
    }

    const thanhViens = this.kiemTraCoCauThanhVien(dto.thanhViens);
    const gvhdMa = this.chuanHoaMa(deTai.maGV);
    const gvhdTen = this.chuanHoaMa(deTai.giangVienHuongDan);

    // Tra cứu khoa của GVHD (nếu đề tài có maGV) và từng thành viên hội đồng ở Academic Service
    const [gvhdInfo, ...memberInfos] = await Promise.all([
      gvhdMa
        ? this.layGiangVienAcademic(gvhdMa, auth, correlationId)
        : Promise.resolve(null),
      ...thanhViens.map((tv) =>
        this.layGiangVienAcademic(tv.maGV, auth, correlationId),
      ),
    ]);

    const xungDotGVHD: ConflictDetail[] = [];
    const xungDotCungKhoa: ConflictDetail[] = [];

    for (const info of memberInfos) {
      if (info.trangThai !== 'HOAT_DONG') {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'HOI_DONG_KHONG_HOP_LE',
          message: `Giảng viên ${info.maGV} đang ở trạng thái ${info.trangThai}, không thể tham gia hội đồng`,
        });
      }

      if (
        (gvhdMa && info.maGV === gvhdMa) ||
        (gvhdTen && info.maGV === gvhdTen)
      ) {
        xungDotGVHD.push({
          maGV: info.maGV,
          hoTen: info.hoTen,
          maKhoa: info.maKhoa,
          loai: 'GV_HUONG_DAN',
          lyDo: 'Là giảng viên hướng dẫn của đề tài',
        });
        continue;
      }

      if (
        this.excludeSameFaculty &&
        gvhdInfo?.maKhoa &&
        info.maKhoa &&
        info.maKhoa === gvhdInfo.maKhoa
      ) {
        xungDotCungKhoa.push({
          maGV: info.maGV,
          hoTen: info.hoTen,
          maKhoa: info.maKhoa,
          loai: 'CUNG_KHOA',
          lyDo: `Cùng khoa (${info.maKhoa}) với giảng viên hướng dẫn ${gvhdInfo.maGV}`,
        });
      }
    }

    if (xungDotGVHD.length > 0) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'XUNG_DOT_LOI_ICH',
        message:
          'Xung đột lợi ích: Giảng viên hướng dẫn không được tham gia hội đồng của đề tài mình hướng dẫn',
        details: {
          xungDot: [...xungDotGVHD, ...xungDotCungKhoa],
          choPhepNgoaiLe: false,
        },
      });
    }

    let lyDoNgoaiLe: string | null = null;
    let coNgoaiLeCungKhoa = false;

    if (xungDotCungKhoa.length > 0) {
      if (!dto.xacNhanNgoaiLe) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'XUNG_DOT_LOI_ICH',
          message:
            'Xung đột lợi ích (BR-20): Có thành viên cùng khoa với giảng viên hướng dẫn. Xác nhận ngoại lệ kèm lý do nếu cần tiếp tục.',
          details: {
            xungDot: xungDotCungKhoa,
            choPhepNgoaiLe: true,
          },
        });
      }
      const lyDo = (dto.lyDoNgoaiLe ?? '').trim();
      if (!lyDo) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'THIEU_LY_DO',
          message: 'Phải nhập lý do khi xác nhận ngoại lệ thành viên cùng khoa',
        });
      }
      lyDoNgoaiLe = lyDo;
      coNgoaiLeCungKhoa = true;
    }

    return { deTai, thanhViens, lyDoNgoaiLe, coNgoaiLeCungKhoa };
  }

  private async layNamHoc(deTai: DeTai, refDate: Date): Promise<string> {
    if (deTai.maDot) {
      const dot = await this.dotRepo.findOne({ where: { maDot: deTai.maDot } });
      if (dot?.namHoc) return dot.namHoc;
    }
    const y = refDate.getFullYear();
    return `${y}-${y + 1}`;
  }

  private tinhChiTietDiem(hoiDong: HoiDong) {
    const thanhViens = hoiDong.thanhViens ?? [];
    const diems = hoiDong.diems ?? [];
    const tongTrongSo = this.criteria.reduce((s, c) => s + c.trongSo, 0);

    const chiTietDiemThanhVien = thanhViens.map((tv) => {
      const maGV = this.chuanHoaMa(tv.maGV);
      const gvScores = diems.filter((d) => this.chuanHoaMa(d.maGV) === maGV);
      const scoreMap = new Map(
        gvScores.map((d) => [this.chuanHoaMa(d.tieuChi), d]),
      );

      const thieuTieuChi = this.criteria
        .filter((c) => !scoreMap.has(c.ma))
        .map((c) => c.ma);

      const daChamDu = thieuTieuChi.length === 0;
      let diemThanhVien: number | null = null;
      if (daChamDu && tongTrongSo > 0) {
        const weightedSum = this.criteria.reduce(
          (sum, c) => sum + Number(scoreMap.get(c.ma)!.diem) * c.trongSo,
          0,
        );
        diemThanhVien = this.round2(weightedSum / tongTrongSo);
      }

      return {
        maGV,
        vaiTro: tv.vaiTro,
        daChamDu,
        thieuTieuChi,
        diemThanhVien,
        chiTiet: this.criteria.map((c) => {
          const rec = scoreMap.get(c.ma);
          return {
            tieuChi: c.ma,
            tenTieuChi: c.ten,
            trongSo: c.trongSo,
            diem: rec ? Number(rec.diem) : null,
            nhanXet: rec?.nhanXet ?? null,
            ngayCapNhat: rec?.ngayCapNhat ?? null,
          };
        }),
      };
    });

    const soThanhVienDaCham = chiTietDiemThanhVien.filter((x) => x.daChamDu).length;

    return {
      chiTietDiemThanhVien,
      soThanhVienDaCham,
      tongThanhVien: thanhViens.length,
    };
  }

  private dinhDangHoiDong(hoiDong: HoiDong, deTai?: DeTai | null) {
    const summary = this.tinhChiTietDiem(hoiDong);
    return {
      maHoiDong: hoiDong.maHoiDong,
      tenHoiDong: hoiDong.tenHoiDong,
      maDeTai: hoiDong.maDeTai,
      tenDeTai: deTai?.tenDeTai ?? null,
      maGVHuongDan: deTai?.maGV ?? null,
      trangThaiDeTai: deTai?.trangThai ?? null,
      ngayThanhLap: hoiDong.ngayThanhLap,
      ngayHop: hoiDong.ngayHop,
      diaDiem: hoiDong.diaDiem,
      trangThai: hoiDong.trangThai,
      lyDoNgoaiLe: hoiDong.lyDoNgoaiLe,
      diemTrungBinh: hoiDong.diemTrungBinh,
      ketLuan: hoiDong.ketLuan,
      soLanChinhSua: hoiDong.soLanChinhSua,
      ngayChot: hoiDong.ngayChot,
      ngayChotDiem: hoiDong.ngayChotDiem,
      thanhViens: hoiDong.thanhViens ?? [],
      diems: hoiDong.diems ?? [],
      tieuChiTrongSo: this.criteria,
      passScore: this.passScore,
      ...summary,
    };
  }

  /** B2 + B3: QTV lập hội đồng */
  async create(
    dto: CreateHoiDongDto,
    user: CurrentUserPayload,
    auth?: string,
    correlationId?: string,
  ) {
    const { deTai, thanhViens, lyDoNgoaiLe, coNgoaiLeCungKhoa } =
      await this.kiemTraDeTaiVaXungDot(dto, auth, correlationId);

    const activeExisting = await this.repo.findOne({
      where: {
        maDeTai: dto.maDeTai,
        trangThai: In(['NHAP', 'DA_CHOT']),
      },
    });
    if (activeExisting) {
      throw new ConflictException({
        statusCode: 409,
        code: 'HOI_DONG_DA_TON_TAI',
        message: `Đề tài #${dto.maDeTai} đã có hội đồng #${activeExisting.maHoiDong} đang hoạt động`,
      });
    }

    const hoiDong = this.repo.create({
      tenHoiDong: dto.tenHoiDong.trim(),
      maDeTai: dto.maDeTai,
      ngayThanhLap: new Date(),
      ngayHop: dto.ngayHop ? new Date(dto.ngayHop) : null,
      diaDiem: dto.diaDiem?.trim() || null,
      trangThai: 'NHAP',
      lyDoNgoaiLe,
      soLanChinhSua: 0,
      thanhViens: thanhViens.map((tv) =>
        this.tvRepo.create({
          maGV: tv.maGV,
          vaiTro: tv.vaiTro,
        }),
      ),
    });

    const saved = await this.repo.save(hoiDong);
    saved.diems = [];

    this.phatNhatKy({
      user,
      hanhDong: 'LAP_HOI_DONG',
      doiTuong: `HoiDong:${saved.maHoiDong}:DeTai:${saved.maDeTai}`,
      correlationId,
    });
    if (coNgoaiLeCungKhoa) {
      this.phatNhatKy({
        user,
        hanhDong: 'NGOAI_LE_XUNG_DOT_HOI_DONG',
        doiTuong: `HoiDong:${saved.maHoiDong}:${lyDoNgoaiLe}`,
        correlationId,
      });
    }

    return this.dinhDangHoiDong(saved, deTai);
  }

  /**
   * Tra cứu lịch họp & kết quả nghiệm thu theo mã đề tài cho QTV, GV và SV đã được duyệt của đề tài.
   * - Hội đồng NHAP: chưa công bố cho SV.
   * - Hội đồng DA_CHOT (đang chấm): SV chỉ thấy lịch họp, phòng họp & danh sách thành viên (ẩn điểm).
   * - Hội đồng DA_CHOT_DIEM: SV xem đủ điểm từng tiêu chí, nhận xét, điểm TB và kết luận.
   */
  async ketQuaTheoDeTai(
    maDeTai: number,
    user: CurrentUserPayload,
    auth?: string,
    correlationId?: string,
  ) {
    const deTai = await this.deTaiRepo.findOne({
      where: { maDeTai, daXoa: false },
    });
    if (!deTai) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY',
        message: `Không tìm thấy đề tài #${maDeTai}`,
      });
    }

    if (user.role === 'SV') {
      let daDuyet = false;
      try {
        const res = await fetch(
          `${this.registrationUrl}/dang-ky?maDeTai=${maDeTai}&trangThai=DA_DUYET&size=1&khongLamGiau=1`,
          {
            headers: {
              ...(auth ? { Authorization: auth } : {}),
              ...(correlationId ? { 'X-Correlation-Id': correlationId } : {}),
            },
            signal: AbortSignal.timeout(2500),
          },
        );
        if (res.ok) {
          const body = (await res.json()) as { total?: number; data?: any[] };
          daDuyet = (body.total ?? body.data?.length ?? 0) > 0;
        }
      } catch {
        daDuyet = false;
      }
      if (!daDuyet) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'KHONG_DU_QUYEN',
          message: 'Bạn chỉ được xem kết quả nghiệm thu của đề tài mình đã được duyệt',
        });
      }
    }

    const hoiDong = await this.repo.findOne({
      where: {
        maDeTai,
        trangThai: In(['DA_CHOT', 'DA_CHOT_DIEM']),
      },
      relations: { thanhViens: true, diems: true },
      order: { maHoiDong: 'DESC' },
    });

    if (!hoiDong) {
      return { coKetQua: false, hoiDong: null };
    }

    const formatted = this.dinhDangHoiDong(hoiDong, deTai);

    // Làm giàu tên & khoa thành viên hội đồng (từ Academic Service)
    const memberCodes = [
      ...new Set((hoiDong.thanhViens ?? []).map((tv) => this.chuanHoaMa(tv.maGV))),
    ];
    const gvInfoEntries = await Promise.all(
      memberCodes.map(async (code) => {
        try {
          const info = await this.layGiangVienAcademic(code, auth, correlationId);
          return [code, info] as const;
        } catch {
          return [code, null] as const;
        }
      }),
    );
    const gvMap = new Map(gvInfoEntries);

    const chiTietCoTen = (formatted.chiTietDiemThanhVien ?? []).map((row: any) => {
      const info = gvMap.get(this.chuanHoaMa(row.maGV));
      const hideScores = user.role === 'SV' && hoiDong.trangThai !== 'DA_CHOT_DIEM';
      return {
        ...row,
        hoTen: info?.hoTen ?? null,
        maKhoa: info?.maKhoa ?? null,
        ...(hideScores
          ? {
              diemThanhVien: null,
              daChamDu: false,
              chiTiet: (row.chiTiet ?? []).map((c: any) => ({
                ...c,
                diem: null,
                nhanXet: null,
              })),
            }
          : {}),
      };
    });

    const thanhViensCoTen = (formatted.thanhViens ?? []).map((tv: any) => {
      const info = gvMap.get(this.chuanHoaMa(tv.maGV));
      return {
        ...tv,
        hoTen: info?.hoTen ?? null,
        maKhoa: info?.maKhoa ?? null,
      };
    });

    const hideScores = user.role === 'SV' && hoiDong.trangThai !== 'DA_CHOT_DIEM';

    return {
      coKetQua: true,
      congBoDiem: !hideScores,
      hoiDong: {
        ...formatted,
        thanhViens: thanhViensCoTen,
        chiTietDiemThanhVien: chiTietCoTen,
        ...(hideScores
          ? {
              diems: [],
              diemTrungBinh: null,
              ketLuan: null,
            }
          : {}),
      },
    };
  }

  /** B7: Tra cứu danh sách hội đồng (hỗ trợ lọc ?maDeTai= và ?trangThai=) */
  async findAll(query: QueryHoiDongDto, user: CurrentUserPayload) {
    const where: Record<string, unknown> = {};
    if (query.maDeTai !== undefined) where.maDeTai = query.maDeTai;
    if (query.trangThai) where.trangThai = query.trangThai;

    const councils = await this.repo.find({
      where,
      relations: { thanhViens: true, diems: true },
      order: { maHoiDong: 'DESC' },
    });

    const deTaiIds = [...new Set(councils.map((c) => c.maDeTai))];
    const deTais = deTaiIds.length
      ? await this.deTaiRepo.findBy({ maDeTai: In(deTaiIds) })
      : [];
    const deTaiMap = new Map(deTais.map((dt) => [dt.maDeTai, dt]));

    const myGV = this.chuanHoaMa(user.maDinhDanh);
    const filtered =
      user.role === 'GV'
        ? councils.filter((hd) => {
            if (!myGV) return false;
            const isMember = (hd.thanhViens ?? []).some(
              (tv) => this.chuanHoaMa(tv.maGV) === myGV,
            );
            const dt = deTaiMap.get(hd.maDeTai);
            const isAdvisor =
              dt && this.chuanHoaMa(dt.maGV) === myGV;
            return isMember || isAdvisor;
          })
        : councils;

    return filtered.map((hd) =>
      this.dinhDangHoiDong(hd, deTaiMap.get(hd.maDeTai) ?? null),
    );
  }

  /** B7: Tra cứu chi tiết 1 hội đồng kèm bảng điểm */
  async findOne(id: number, user: CurrentUserPayload) {
    const hoiDong = await this.repo.findOne({
      where: { maHoiDong: id },
      relations: { thanhViens: true, diems: true },
    });
    if (!hoiDong) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY',
        message: `Không tìm thấy hội đồng #${id}`,
      });
    }

    const deTai = await this.deTaiRepo.findOne({
      where: { maDeTai: hoiDong.maDeTai },
    });

    if (user.role === 'GV') {
      const myGV = this.chuanHoaMa(user.maDinhDanh);
      const isMember = (hoiDong.thanhViens ?? []).some(
        (tv) => this.chuanHoaMa(tv.maGV) === myGV,
      );
      const isAdvisor = deTai && this.chuanHoaMa(deTai.maGV) === myGV;
      if (!myGV || (!isMember && !isAdvisor)) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'KHONG_CO_QUYEN',
          message: 'Bạn không thuộc hội đồng này và không phải giảng viên hướng dẫn',
        });
      }
    }

    return this.dinhDangHoiDong(hoiDong, deTai);
  }

  /** Sửa hội đồng (chỉ khi ở trạng thái NHAP) */
  async update(
    id: number,
    dto: CreateHoiDongDto,
    user: CurrentUserPayload,
    auth?: string,
    correlationId?: string,
  ) {
    const existing = await this.repo.findOne({
      where: { maHoiDong: id },
      relations: { thanhViens: true, diems: true },
    });
    if (!existing) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY',
        message: `Không tìm thấy hội đồng #${id}`,
      });
    }

    if (existing.trangThai !== 'NHAP') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: `Không thể sửa hội đồng đã ở trạng thái ${existing.trangThai}`,
      });
    }

    const { deTai, thanhViens, lyDoNgoaiLe, coNgoaiLeCungKhoa } =
      await this.kiemTraDeTaiVaXungDot(dto, auth, correlationId);

    if (dto.maDeTai !== existing.maDeTai) {
      const activeOther = await this.repo.findOne({
        where: {
          maDeTai: dto.maDeTai,
          trangThai: In(['NHAP', 'DA_CHOT']),
        },
      });
      if (activeOther && activeOther.maHoiDong !== id) {
        throw new ConflictException({
          statusCode: 409,
          code: 'HOI_DONG_DA_TON_TAI',
          message: `Đề tài #${dto.maDeTai} đã có hội đồng #${activeOther.maHoiDong} đang hoạt động`,
        });
      }
    }

    await this.tvRepo.delete({ maHoiDong: id });
    existing.tenHoiDong = dto.tenHoiDong.trim();
    existing.maDeTai = dto.maDeTai;
    if (dto.ngayHop !== undefined) {
      existing.ngayHop = dto.ngayHop ? new Date(dto.ngayHop) : null;
    }
    if (dto.diaDiem !== undefined) {
      existing.diaDiem = dto.diaDiem.trim() || null;
    }
    existing.lyDoNgoaiLe = lyDoNgoaiLe;
    existing.thanhViens = thanhViens.map((tv) =>
      this.tvRepo.create({
        maHoiDong: id,
        maGV: tv.maGV,
        vaiTro: tv.vaiTro,
      }),
    );

    const saved = await this.repo.save(existing);

    this.phatNhatKy({
      user,
      hanhDong: 'SUA_HOI_DONG',
      doiTuong: `HoiDong:${saved.maHoiDong}`,
      correlationId,
    });
    if (coNgoaiLeCungKhoa) {
      this.phatNhatKy({
        user,
        hanhDong: 'NGOAI_LE_XUNG_DOT_HOI_DONG',
        doiTuong: `HoiDong:${saved.maHoiDong}:${lyDoNgoaiLe}`,
        correlationId,
      });
    }

    return this.dinhDangHoiDong(saved, deTai);
  }

  /** Xóa hội đồng (chỉ khi ở trạng thái NHAP) */
  async remove(
    id: number,
    user: CurrentUserPayload,
    correlationId?: string,
  ): Promise<{ message: string; maHoiDong: number }> {
    const existing = await this.repo.findOne({ where: { maHoiDong: id } });
    if (!existing) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY',
        message: `Không tìm thấy hội đồng #${id}`,
      });
    }
    if (existing.trangThai !== 'NHAP') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: `Không thể xóa hội đồng đã ở trạng thái ${existing.trangThai}`,
      });
    }

    await this.repo.delete({ maHoiDong: id });
    this.phatNhatKy({
      user,
      hanhDong: 'XOA_HOI_DONG',
      doiTuong: `HoiDong:${id}`,
      correlationId,
    });
    return { message: 'Đã xóa hội đồng thành công', maHoiDong: id };
  }

  /** B4: QTV chốt hội đồng (NHAP -> DA_CHOT), phát EV-15 (HoiDongDuocLap) */
  async chotHoiDong(
    id: number,
    dto: ChotHoiDongDto,
    user: CurrentUserPayload,
    correlationId?: string,
  ) {
    const hoiDong = await this.repo.findOne({
      where: { maHoiDong: id },
      relations: { thanhViens: true, diems: true },
    });
    if (!hoiDong) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY',
        message: `Không tìm thấy hội đồng #${id}`,
      });
    }

    if (hoiDong.trangThai !== 'NHAP') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: `Hội đồng đang ở trạng thái ${hoiDong.trangThai}, không thể chốt lại`,
      });
    }

    const deTai = await this.deTaiRepo.findOne({
      where: { maDeTai: hoiDong.maDeTai, daXoa: false },
    });
    if (!deTai) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY',
        message: `Không tìm thấy đề tài #${hoiDong.maDeTai}`,
      });
    }
    if (deTai.trangThai !== 'CHO_NGHIEM_THU') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: `Đề tài phải ở trạng thái CHO_NGHIEM_THU để chốt hội đồng (hiện tại: ${deTai.trangThai})`,
      });
    }

    this.kiemTraCoCauThanhVien(
      (hoiDong.thanhViens ?? []).map((tv) => ({
        maGV: tv.maGV,
        vaiTro: tv.vaiTro,
      })),
    );

    const now = new Date();
    if (dto?.ngayHop) {
      hoiDong.ngayHop = new Date(dto.ngayHop);
    } else if (!hoiDong.ngayHop) {
      hoiDong.ngayHop = now;
    }
    if (dto?.diaDiem !== undefined) {
      hoiDong.diaDiem = dto.diaDiem.trim() || null;
    }

    hoiDong.trangThai = 'DA_CHOT';
    hoiDong.ngayChot = now;

    const saved = await this.repo.save(hoiDong);
    const namHoc = await this.layNamHoc(deTai, saved.ngayHop ?? now);

    // Phát EV-15 (HoiDongDuocLap) sang Notification & Report
    this.phatSuKien(
      EVENT_CATALOG.EV_15.eventType,
      EVENT_CATALOG.EV_15.routingKey,
      {
        maHoiDong: saved.maHoiDong,
        maDeTai: saved.maDeTai,
        maGV: deTai.maGV ?? null,
        thanhVien: (saved.thanhViens ?? []).map((tv) => ({
          maGV: this.chuanHoaMa(tv.maGV),
          vaiTro: this.chuanHoaMa(tv.vaiTro),
        })),
        thanhVienMaGV: (saved.thanhViens ?? []).map((tv) =>
          this.chuanHoaMa(tv.maGV),
        ),
        ngayHop: (saved.ngayHop ?? now).toISOString(),
        diaDiem: saved.diaDiem ?? null,
        namHoc,
      },
      correlationId,
    );

    this.phatNhatKy({
      user,
      hanhDong: 'CHOT_HOI_DONG',
      doiTuong: `HoiDong:${saved.maHoiDong}`,
      correlationId,
    });

    return this.dinhDangHoiDong(saved, deTai);
  }

  /** B5: Thành viên hội đồng chấm điểm theo tiêu chí SCORE_WEIGHTS (FR-29) */
  async chamDiem(
    id: number,
    dto: ChamDiemDto,
    user: CurrentUserPayload,
    correlationId?: string,
  ) {
    const maGV = this.chuanHoaMa(user.maDinhDanh);
    if (!maGV) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_CO_QUYEN',
        message: 'Tài khoản không có mã giảng viên hợp lệ',
      });
    }

    const hoiDong = await this.repo.findOne({
      where: { maHoiDong: id },
      relations: { thanhViens: true, diems: true },
    });
    if (!hoiDong) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY',
        message: `Không tìm thấy hội đồng #${id}`,
      });
    }

    if (hoiDong.trangThai === 'NHAP') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: 'Hội đồng chưa được quản trị viên chốt, chưa thể chấm điểm',
      });
    }
    if (hoiDong.trangThai === 'DA_CHOT_DIEM') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: 'Hội đồng đã chốt điểm, không thể chỉnh sửa điểm',
      });
    }

    const isMember = (hoiDong.thanhViens ?? []).some(
      (tv) => this.chuanHoaMa(tv.maGV) === maGV,
    );
    if (!isMember) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_CO_QUYEN',
        message: 'Chỉ thành viên hội đồng mới được chấm điểm',
      });
    }

    const validCriteria = new Set(this.criteria.map((c) => c.ma));
    const seenCriteria = new Set<string>();
    const normalizedItems = (dto.diems ?? []).map((item) => {
      const tieuChi = this.chuanHoaMa(item.tieuChi);
      const diem = Number(item.diem);
      if (!validCriteria.has(tieuChi)) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'DU_LIEU_KHONG_HOP_LE',
          message: `Tiêu chí "${item.tieuChi}" không hợp lệ. Hợp lệ: ${[...validCriteria].join(', ')}`,
        });
      }
      if (seenCriteria.has(tieuChi)) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'DU_LIEU_KHONG_HOP_LE',
          message: `Tiêu chí "${tieuChi}" bị trùng trong yêu cầu chấm điểm`,
        });
      }
      seenCriteria.add(tieuChi);

      if (!Number.isFinite(diem) || diem < 0 || diem > 10) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'DU_LIEU_KHONG_HOP_LE',
          message: `Điểm của tiêu chí "${tieuChi}" phải nằm trong khoảng từ 0 đến 10`,
        });
      }

      return {
        tieuChi,
        diem: this.round2(diem),
        nhanXet: item.nhanXet?.trim() || null,
      };
    });

    const existingScores = await this.diemRepo.find({
      where: { maHoiDong: id, maGV },
    });
    const existingByCriteria = new Map(
      existingScores.map((s) => [this.chuanHoaMa(s.tieuChi), s]),
    );

    const toSave: DiemNghiemThu[] = normalizedItems.map((item) => {
      const found = existingByCriteria.get(item.tieuChi);
      if (found) {
        found.diem = item.diem;
        found.nhanXet = item.nhanXet;
        return found;
      }
      return this.diemRepo.create({
        maHoiDong: id,
        maGV,
        tieuChi: item.tieuChi,
        diem: item.diem,
        nhanXet: item.nhanXet,
      });
    });

    await this.diemRepo.save(toSave);

    const updated = await this.repo.findOne({
      where: { maHoiDong: id },
      relations: { thanhViens: true, diems: true },
    });
    const deTai = await this.deTaiRepo.findOne({
      where: { maDeTai: hoiDong.maDeTai },
    });

    this.phatNhatKy({
      user,
      hanhDong: 'CHAM_DIEM_HOI_DONG',
      doiTuong: `HoiDong:${id}:GV:${maGV}`,
      correlationId,
    });

    const formatted = this.dinhDangHoiDong(updated!, deTai);
    const diemCuaToi = formatted.chiTietDiemThanhVien.find(
      (x) => x.maGV === maGV,
    );

    return {
      ...formatted,
      diemCuaToi: diemCuaToi ?? null,
    };
  }

  /** B6: Chủ tịch hội đồng chốt điểm và kết luận nghiệm thu (BR-21, EV-16) */
  async chotDiem(
    id: number,
    user: CurrentUserPayload,
    correlationId?: string,
  ) {
    const maGV = this.chuanHoaMa(user.maDinhDanh);
    if (!maGV) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_CO_QUYEN',
        message: 'Tài khoản không có mã giảng viên hợp lệ',
      });
    }

    const hoiDong = await this.repo.findOne({
      where: { maHoiDong: id },
      relations: { thanhViens: true, diems: true },
    });
    if (!hoiDong) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'KHONG_TIM_THAY',
        message: `Không tìm thấy hội đồng #${id}`,
      });
    }

    if (hoiDong.trangThai === 'NHAP') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: 'Hội đồng chưa được quản trị viên chốt, chưa thể chốt điểm',
      });
    }
    if (hoiDong.trangThai === 'DA_CHOT_DIEM') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: 'Hội đồng đã chốt điểm và kết luận trước đó',
      });
    }

    const isChuTich = (hoiDong.thanhViens ?? []).some(
      (tv) =>
        this.chuanHoaMa(tv.maGV) === maGV &&
        this.chuanHoaMa(tv.vaiTro) === 'CHU_TICH',
    );
    if (!isChuTich) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_CO_QUYEN',
        message: 'Chỉ Chủ tịch hội đồng mới được chốt điểm và kết luận',
      });
    }

    const { chiTietDiemThanhVien } = this.tinhChiTietDiem(hoiDong);
    const thieuDiem = chiTietDiemThanhVien
      .filter((tv) => !tv.daChamDu)
      .map((tv) => ({
        maGV: tv.maGV,
        vaiTro: tv.vaiTro,
        thieuTieuChi: tv.thieuTieuChi,
      }));

    if (thieuDiem.length > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'CHUA_DU_DIEM',
        message: 'Chưa thể chốt điểm vì vẫn còn thành viên chưa chấm đủ tất cả tiêu chí',
        details: { thieuDiem },
      });
    }

    if (chiTietDiemThanhVien.length === 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'HOI_DONG_KHONG_HOP_LE',
        message: 'Hội đồng không có thành viên nào để tính điểm',
      });
    }

    // BR-21: điểm đề tài = trung bình các thành viên
    const tongDiemThanhVien = chiTietDiemThanhVien.reduce(
      (sum, tv) => sum + Number(tv.diemThanhVien ?? 0),
      0,
    );
    const diemTB = this.round2(tongDiemThanhVien / chiTietDiemThanhVien.length);
    const ketLuan: KetLuanNghiemThu =
      diemTB >= this.passScore ? 'DAT' : 'CHUA_DAT';

    const soLanChuaDatTruoc = await this.repo.count({
      where: {
        maDeTai: hoiDong.maDeTai,
        trangThai: 'DA_CHOT_DIEM',
        ketLuan: 'CHUA_DAT',
      },
    });

    // Đổi trạng thái đề tài bằng hàm dùng chung của Khang (không tự ghi vào bảng DeTai)
    let deTaiSau: DeTai | null = null;
    let canQtvQuyetDinh = false;

    if (ketLuan === 'DAT') {
      deTaiSau = await this.deTaiService.chuyenTrangThai(
        hoiDong.maDeTai,
        'DA_NGHIEM_THU',
        maGV,
      );
    } else if (soLanChuaDatTruoc < 1) {
      deTaiSau = await this.deTaiService.chuyenTrangThai(
        hoiDong.maDeTai,
        'DANG_THUC_HIEN',
        maGV,
      );
    } else {
      // Đã quá 1 lần chỉnh sửa -> giữ trạng thái hiện tại để QTV quyết định
      canQtvQuyetDinh = true;
      deTaiSau = await this.deTaiRepo.findOne({
        where: { maDeTai: hoiDong.maDeTai },
      });
    }

    const now = new Date();
    hoiDong.trangThai = 'DA_CHOT_DIEM';
    hoiDong.diemTrungBinh = diemTB;
    hoiDong.ketLuan = ketLuan;
    hoiDong.soLanChinhSua =
      ketLuan === 'CHUA_DAT' ? soLanChuaDatTruoc + 1 : soLanChuaDatTruoc;
    hoiDong.ngayChotDiem = now;

    const saved = await this.repo.save(hoiDong);
    const deTaiRef =
      deTaiSau ??
      (await this.deTaiRepo.findOne({ where: { maDeTai: hoiDong.maDeTai } }));
    const namHoc = deTaiRef
      ? await this.layNamHoc(deTaiRef, now)
      : `${now.getFullYear()}-${now.getFullYear() + 1}`;

    // Phát EV-16 (KetQuaNghiemThu) sang Notification & Report
    this.phatSuKien(
      EVENT_CATALOG.EV_16.eventType,
      EVENT_CATALOG.EV_16.routingKey,
      {
        maHoiDong: saved.maHoiDong,
        maDeTai: saved.maDeTai,
        maGV: deTaiRef?.maGV ?? null,
        ketLuan,
        ketQua: ketLuan,
        diemTB,
        diem: diemTB,
        ngayNghiemThu: now.toISOString(),
        namHoc,
      },
      correlationId,
    );

    this.phatNhatKy({
      user,
      hanhDong: 'CHOT_DIEM_HOI_DONG',
      doiTuong: `HoiDong:${saved.maHoiDong}:KetLuan:${ketLuan}:${diemTB}`,
      correlationId,
    });

    return {
      ...this.dinhDangHoiDong(saved, deTaiRef),
      canQtvQuyetDinh,
      trangThaiDeTaiMoi: deTaiRef?.trangThai ?? null,
    };
  }
}
