import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { Repository } from 'typeorm';
import type { CurrentUserPayload } from '@app/common';
import { DeTai } from './de-tai.entity';
import { DotDeTai } from './dot-de-tai.entity';
import { HoSoDeTai } from './ho-so-de-tai.entity';
import { LOAI_HO_SO_HOP_LE } from './dto/nop-ho-so.dto';

interface RegistrationCheckRes {
  data?: Array<{ maSV?: string; trangThai?: string }>;
  total?: number;
}

@Injectable()
export class HoSoDeTaiService {
  private readonly registrationUrl: string;
  private readonly fileTypes: string[];
  private readonly fileMaxMb: number;
  private readonly uploadRoot: string;

  constructor(
    @InjectRepository(HoSoDeTai)
    private readonly hoSoRepository: Repository<HoSoDeTai>,
    @InjectRepository(DeTai)
    private readonly deTaiRepository: Repository<DeTai>,
    @InjectRepository(DotDeTai)
    private readonly dotRepository: Repository<DotDeTai>,
    config: ConfigService,
  ) {
    this.registrationUrl = config.get<string>('REGISTRATION_URL', 'http://localhost:3003');
    this.fileTypes = config
      .get<string>('FILE_TYPES', '.pdf,.docx')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    this.fileMaxMb = Number(config.get('FILE_MAX_MB', 10));
    this.uploadRoot = path.resolve(
      process.cwd(),
      config.get<string>('UPLOAD_DIR', 'apps/de-tai-service/uploads'),
    );
  }

  private chuanHoaMa(ma?: string | null): string {
    return (ma ?? '').trim().toUpperCase();
  }

  private async timDeTai(maDeTai: number): Promise<DeTai> {
    const deTai = await this.deTaiRepository.findOneBy({ maDeTai, daXoa: false });
    if (!deTai) {
      throw new NotFoundException(`Không tìm thấy đề tài với ID: ${maDeTai}`);
    }
    return deTai;
  }

  private async svCoDangKyDuocDuyet(
    maDeTai: number,
    maSV: string,
    auth?: string,
  ): Promise<boolean> {
    let res: Response;
    try {
      const url =
        `${this.registrationUrl}/dang-ky?maDeTai=${maDeTai}` +
        `&maSV=${encodeURIComponent(maSV)}&trangThai=DA_DUYET&size=1&khongLamGiau=1`;
      res = await fetch(url, {
        headers: auth ? { Authorization: auth } : {},
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'DICH_VU_KHONG_PHAN_HOI',
        message: 'Dịch vụ đăng ký không phản hồi',
      });
    }

    if (!res.ok) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'DICH_VU_KHONG_PHAN_HOI',
        message: 'Dịch vụ đăng ký trả về lỗi',
      });
    }

    const body = (await res.json()) as RegistrationCheckRes;
    const total = body.total ?? body.data?.length ?? 0;
    return total > 0;
  }

  /** Chỉ GV phụ trách hoặc SV có đăng ký DA_DUYET của đề tài được nộp/xem; QTV được xem */
  private async kiemTraQuyenHoSo(
    deTai: DeTai,
    user: CurrentUserPayload,
    choPhepQtv: boolean,
    auth?: string,
  ): Promise<string> {
    if (choPhepQtv && user.role === 'QTV') {
      return user.username;
    }

    const ma = this.chuanHoaMa(user.maDinhDanh);
    if (user.role === 'GV') {
      if (ma && ma === this.chuanHoaMa(deTai.maGV)) {
        return ma;
      }
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Chỉ giảng viên phụ trách đề tài mới được thao tác hồ sơ',
      });
    }

    if (user.role === 'SV') {
      if (!ma) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'KHONG_DU_QUYEN',
          message: 'Tài khoản sinh viên chưa gắn mã sinh viên',
        });
      }
      const hopLe = await this.svCoDangKyDuocDuyet(deTai.maDeTai, ma, auth);
      if (hopLe) return ma;
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Chỉ sinh viên đã được duyệt đăng ký đề tài mới được thao tác hồ sơ',
      });
    }

    throw new ForbiddenException({
      statusCode: 403,
      code: 'KHONG_DU_QUYEN',
      message: 'Bạn không có quyền truy cập hồ sơ đề tài này',
    });
  }

  private kiemTraTep(file?: Express.Multer.File): string {
    if (!file) {
      throw new BadRequestException('Vui lòng đính kèm tệp hồ sơ');
    }

    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!this.fileTypes.includes(ext)) {
      throw new BadRequestException(
        `Định dạng tệp không hợp lệ. Chỉ chấp nhận: ${this.fileTypes.join(', ')}`,
      );
    }

    const maxBytes = this.fileMaxMb * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new PayloadTooLargeException(
        `Kích thước tệp vượt quá giới hạn ${this.fileMaxMb} MB`,
      );
    }

    return ext;
  }

  private async kiemTraHanNop(deTai: DeTai, loai: string): Promise<void> {
    if (!deTai.maDot) return;
    const dot = await this.dotRepository.findOneBy({ maDot: deTai.maDot });
    if (!dot) return;

    const now = Date.now();
    const hanMoc =
      loai === 'BAO_CAO_TONG_KET'
        ? new Date(dot.hanTongKet).getTime()
        : new Date(dot.hanTienDo).getTime();

    if (now > hanMoc) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'NGOAI_HAN',
        message: 'Đã quá hạn nộp loại hồ sơ này trong đợt',
      });
    }
  }

  private phatSuKienHoSo(_hoSo: HoSoDeTai): void {
    try {
      // TODO (A6 / sau khi Khoa hoàn thành libs/events): phát EV-17 (HoSoDuocNop)
    } catch {
      // Không làm hỏng thao tác nộp hồ sơ khi kênh sự kiện chưa sẵn sàng
    }
  }

  private suaMaTenTep(raw?: string | null): string {
    const clean = (raw ?? '').trim();
    if (!clean) return '';
    if (!/[^\u0000-\u00ff]/.test(clean)) {
      const decoded = Buffer.from(clean, 'latin1').toString('utf8');
      if (!decoded.includes('\uFFFD') && decoded !== clean) {
        return path.basename(decoded);
      }
    }
    return path.basename(clean);
  }

  private dinhDangHoSo(hoSo: HoSoDeTai) {
    return {
      maHoSo: hoSo.maHoSo,
      maDeTai: hoSo.maDeTai,
      loai: hoSo.loai,
      phienBan: hoSo.phienBan,
      duongDan: hoSo.duongDan,
      tenTep: this.suaMaTenTep(hoSo.tenTep) || hoSo.tenTep,
      kichThuoc: hoSo.kichThuoc,
      nguoiNop: hoSo.nguoiNop,
      ngayNop: hoSo.ngayNop ? new Date(hoSo.ngayNop).toISOString() : undefined,
    };
  }

  /** FR-27 (B3): Nộp hồ sơ đề tài, tạo phiên bản mới không ghi đè (BR-23) */
  async nopHoSo(
    maDeTai: number,
    loai: string,
    file: Express.Multer.File | undefined,
    user: CurrentUserPayload,
    auth?: string,
  ) {
    const deTai = await this.timDeTai(maDeTai);
    const nguoiNop = await this.kiemTraQuyenHoSo(deTai, user, false, auth);

    const loaiChuan = this.chuanHoaMa(loai);
    if (!LOAI_HO_SO_HOP_LE.includes(loaiChuan as any)) {
      throw new BadRequestException(
        'Loại hồ sơ phải là THUYET_MINH, BAO_CAO_TIEN_DO hoặc BAO_CAO_TONG_KET',
      );
    }

    const ext = this.kiemTraTep(file);
    await this.kiemTraHanNop(deTai, loaiChuan);

    const banCu = await this.hoSoRepository.findOne({
      where: { maDeTai, loai: loaiChuan },
      order: { phienBan: 'DESC' },
    });
    const phienBan = (banCu?.phienBan ?? 0) + 1;

    const relativeDir = path.join(`de-tai-${maDeTai}`);
    const fileName = `${loaiChuan.toLowerCase()}-v${phienBan}-${Date.now()}${ext}`;
    const fullDir = path.join(this.uploadRoot, relativeDir);
    const fullPath = path.join(fullDir, fileName);
    const duongDan = path.posix.join('uploads', `de-tai-${maDeTai}`, fileName);

    await fs.mkdir(fullDir, { recursive: true });
    await fs.writeFile(fullPath, file!.buffer);

    try {
      const entity = this.hoSoRepository.create({
        maDeTai,
        loai: loaiChuan,
        phienBan,
        duongDan,
        tenTep: this.suaMaTenTep(file!.originalname) || fileName,
        kichThuoc: file!.size,
        nguoiNop,
      });
      const saved = await this.hoSoRepository.save(entity);
      this.phatSuKienHoSo(saved);
      return this.dinhDangHoSo(saved);
    } catch (e) {
      await fs.unlink(fullPath).catch(() => null);
      throw e;
    }
  }

  /** FR-27 (B3): Xem danh sách phiên bản hồ sơ của đề tài */
  async danhSachHoSo(
    maDeTai: number,
    user: CurrentUserPayload,
    loai?: string,
    auth?: string,
  ) {
    const deTai = await this.timDeTai(maDeTai);
    await this.kiemTraQuyenHoSo(deTai, user, true, auth);

    const where: Record<string, any> = { maDeTai };
    if (loai?.trim()) {
      where.loai = this.chuanHoaMa(loai);
    }

    const rows = await this.hoSoRepository.find({
      where,
      order: { loai: 'ASC', phienBan: 'DESC' },
    });
    return rows.map((r) => this.dinhDangHoSo(r));
  }

  /** FR-27: Lấy nội dung tệp hồ sơ để xem trước hoặc tải xuống */
  async layTepHoSo(
    maDeTai: number,
    maHoSo: number,
    user: CurrentUserPayload,
    auth?: string,
  ) {
    const deTai = await this.timDeTai(maDeTai);
    await this.kiemTraQuyenHoSo(deTai, user, true, auth);

    const hoSo = await this.hoSoRepository.findOneBy({ maHoSo, maDeTai });
    if (!hoSo) {
      throw new NotFoundException(`Không tìm thấy hồ sơ với ID: ${maHoSo}`);
    }

    const rel = (hoSo.duongDan || '').replace(/^uploads[/\\]/, '');
    const fullPath = path.resolve(this.uploadRoot, rel);
    if (!fullPath.startsWith(this.uploadRoot + path.sep)) {
      throw new NotFoundException('Đường dẫn hồ sơ không hợp lệ');
    }

    let buffer: Buffer;
    try {
      buffer = await fs.readFile(fullPath);
    } catch {
      throw new NotFoundException('Không tìm thấy tệp hồ sơ trên máy chủ');
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType =
      ext === '.pdf'
        ? 'application/pdf'
        : ext === '.docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/octet-stream';

    return {
      buffer,
      tenTep: this.suaMaTenTep(hoSo.tenTep) || path.basename(fullPath),
      contentType,
    };
  }

  /** Xóa tệp hồ sơ: QTV xóa mọi hồ sơ; GV xóa hồ sơ đề tài mình hướng dẫn/tự nộp; SV xóa hồ sơ do chính mình nộp */
  async xoaHoSo(
    maDeTai: number,
    maHoSo: number,
    user: CurrentUserPayload,
  ): Promise<{ message: string; maHoSo: number }> {
    const deTai = await this.timDeTai(maDeTai);
    const hoSo = await this.hoSoRepository.findOneBy({ maHoSo, maDeTai });
    if (!hoSo) {
      throw new NotFoundException(`Không tìm thấy hồ sơ với ID: ${maHoSo}`);
    }

    const maNguoiDung = this.chuanHoaMa(user.maDinhDanh);
    const nguoiNop = this.chuanHoaMa(hoSo.nguoiNop);
    const maGvDeTai = this.chuanHoaMa(deTai.maGV);

    let allowed = false;
    if (user.role === 'QTV') {
      allowed = true;
    } else if (user.role === 'GV') {
      allowed =
        Boolean(maNguoiDung) &&
        (maNguoiDung === maGvDeTai || maNguoiDung === nguoiNop);
    } else if (user.role === 'SV') {
      allowed = Boolean(maNguoiDung) && maNguoiDung === nguoiNop;
    }

    if (!allowed) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Bạn chỉ được xóa hồ sơ do chính mình nộp hoặc thuộc đề tài bạn hướng dẫn',
      });
    }

    await this.hoSoRepository.delete({ maHoSo, maDeTai });

    // Xóa tệp vật lý trên ổ đĩa (nếu còn tồn tại)
    const rel = (hoSo.duongDan || '').replace(/^uploads[/\\]/, '');
    if (rel) {
      const fullPath = path.resolve(this.uploadRoot, rel);
      if (fullPath.startsWith(this.uploadRoot + path.sep)) {
        await fs.unlink(fullPath).catch(() => {});
      }
    }

    return { message: 'Đã xóa hồ sơ thành công', maHoSo };
  }
}
