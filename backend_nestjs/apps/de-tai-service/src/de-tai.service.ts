import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import type { CurrentUserPayload } from '@app/common';
import { DeTai } from './de-tai.entity';
import { DotDeTai } from './dot-de-tai.entity';
import { CreateDeTaiDto } from './dto/create-de-tai.dto';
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

@Injectable()
export class DeTaiService {
  private readonly academicUrl: string;
  private readonly topicMaxPerGv: number;

  constructor(
    @InjectRepository(DeTai)
    private readonly deTaiRepository: Repository<DeTai>,
    @InjectRepository(DotDeTai)
    private readonly dotRepository: Repository<DotDeTai>,
    config: ConfigService,
  ) {
    this.academicUrl = config.get<string>('ACADEMIC_URL', 'http://localhost:3001');
    this.topicMaxPerGv = Number(config.get('TOPIC_MAX_PER_GV', 5));
  }

  private chuanHoaMa(ma?: string | null): string {
    return (ma ?? '').trim().toUpperCase();
  }

  /** Gọi GET tới Academic Service với timeout 3 giây, chuyển tiếp Authorization */
  private async goiAcademicGet<T>(
    path: string,
    notFoundCode: string,
    notFoundMsg: string,
    auth?: string,
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.academicUrl}${path}`, {
        headers: auth ? { Authorization: auth } : {},
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'DICH_VU_KHONG_PHAN_HOI',
        message: 'Dịch vụ học vụ không phản hồi',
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
        message: 'Dịch vụ học vụ trả về lỗi',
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

    const gv = await this.goiAcademicGet<AcademicGiangVien>(
      `/giang-vien/${encodeURIComponent(code)}`,
      'KHONG_TIM_THAY_GV',
      `Không tìm thấy giảng viên có mã ${code}`,
      auth,
    );

    if (gv.trangThai === 'NGUNG_HOAT_DONG') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'GIANG_VIEN_NGUNG_HOAT_DONG',
        message: 'Giảng viên đã ngừng hoạt động, không thể đề xuất đề tài mới',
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

    const nganh = await this.goiAcademicGet<AcademicNganh>(
      `/nganh/${encodeURIComponent(code)}`,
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
  private async kiemTraGioiHanDeTai(maGV: string, maDot: number): Promise<void> {
    const soDeTai = await this.deTaiRepository.count({
      where: {
        maGV,
        maDot,
        daXoa: false,
        trangThai: Not(In(['BI_TU_CHOI', 'DA_HUY'])),
      },
    });

    if (soDeTai >= this.topicMaxPerGv) {
      throw new ConflictException({
        statusCode: 409,
        code: 'VUOT_SO_DE_TAI',
        message: `Giảng viên đã đạt tối đa ${this.topicMaxPerGv} đề tài trong đợt`,
      });
    }
  }

  /** Phát EV-02 và EV-12 (không chặn lưu đề tài nếu AI Service hoặc RabbitMQ ngừng) */
  private phatSuKienSauTao(_deTai: DeTai): void {
    try {
      // TODO (A6 / sau khi Khoa hoàn thành libs/events): phát EV-02 (DeTaiDuocDeXuat) và EV-12 (DeTaiCanKiemTraTrung)
    } catch {
      // Đề tài vẫn giữ mức trùng CHUA_KIEM_TRA khi kênh sự kiện hoặc AI Service lỗi
    }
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
    this.phatSuKienSauTao(saved);
    return saved;
  }

  // Lấy danh sách đề tài, hỗ trợ lọc theo maGV
  async getAllDeTai(maGV?: string): Promise<DeTai[]> {
    const code = this.chuanHoaMa(maGV);
    if (code) {
      return await this.deTaiRepository.find({ where: { maGV: code, daXoa: false } });
    }
    return await this.deTaiRepository.find({ where: { daXoa: false } });
  }

  // Lấy 1 đề tài theo mã
  async findOne(id: number): Promise<DeTai> {
    const deTai = await this.deTaiRepository.findOneBy({ maDeTai: id, daXoa: false });
    if (!deTai) {
      throw new NotFoundException(`Không tìm thấy đề tài với ID: ${id}`);
    }
    return deTai;
  }

  // Cập nhật đề tài: GV chỉ sửa được đề tài của mình và không được đổi MaGV sang người khác
  async update(
    id: number,
    data: UpdateDeTaiDto,
    user: CurrentUserPayload,
    auth?: string,
  ): Promise<DeTai> {
    const deTai = await this.findOne(id);
    this.kiemTraQuyenSoHuu(deTai, user);

    let nextMaGV = deTai.maGV;
    let nextTenGV = deTai.giangVienHuongDan;

    if (user.role === 'QTV' && data.maGV !== undefined) {
      const gv = await this.xacMinhGiangVien(data.maGV, auth);
      nextMaGV = gv.maGV;
      nextTenGV = gv.hoTen;
    } else if (user.role === 'GV') {
      nextMaGV = this.chuanHoaMa(user.maDinhDanh);
    }

    const {
      maGV: _ignoredMaGV,
      giangVienHuongDan: _ignoredTenGV,
      soLuongToiDa,
      chiTieu,
      ...rest
    } = data;
    Object.assign(deTai, rest, {
      maGV: nextMaGV,
      giangVienHuongDan: nextTenGV,
      chiTieu: chiTieu ?? soLuongToiDa ?? deTai.chiTieu,
    });
    return await this.deTaiRepository.save(deTai);
  }

  // Xóa đề tài: GV chỉ xóa được đề tài của mình
  async remove(id: number, user: CurrentUserPayload): Promise<{ message: string }> {
    const deTai = await this.findOne(id);
    this.kiemTraQuyenSoHuu(deTai, user);

    try {
      await this.deTaiRepository.remove(deTai);
    } catch (e: any) {
      const errno = e?.errno ?? e?.driverError?.errno;
      const code = e?.code ?? e?.driverError?.code;
      if (errno === 1451 || code === 'ER_ROW_IS_REFERENCED_2') {
        throw new ConflictException(
          'Không thể xóa: đề tài đã có sinh viên đăng ký',
        );
      }
      throw e;
    }
    return { message: `Đã xóa thành công đề tài có ID: ${id}` };
  }
}
