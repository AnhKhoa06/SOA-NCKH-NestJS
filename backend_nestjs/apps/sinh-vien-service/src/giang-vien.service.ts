import {
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import 'multer';
import type { CurrentUserPayload } from '@app/common';
import { GiangVien } from './giang-vien.entity';
import { Khoa } from './khoa.entity';
import { CreateGiangVienDto } from './dto/create-giang-vien.dto';
import { UpdateGiangVienDto } from './dto/update-giang-vien.dto';
import { QueryGiangVienDto } from './dto/query-giang-vien.dto';
import { chayImportDong, docBangImport, layGiaTriCot } from './import.util';
import { AcademicEventsService } from './academic-events.service';

@Injectable()
export class GiangVienService {
  constructor(
    @InjectRepository(GiangVien) private readonly repo: Repository<GiangVien>,
    @InjectRepository(Khoa) private readonly khoaRepo: Repository<Khoa>,
    @Optional() private readonly events?: AcademicEventsService,
  ) {}

  private async kiemTraKhoa(maKhoa?: string): Promise<void> {
    if (!maKhoa) return;
    const khoa = await this.khoaRepo.findOne({ where: { maKhoa } });
    if (!khoa || khoa.trangThai !== 'HOAT_DONG') {
      throw new NotFoundException(`Không tìm thấy khoa ${maKhoa}`);
    }
  }

  async create(
    dto: CreateGiangVienDto,
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<GiangVien> {
    const maGV = dto.maGV.trim().toUpperCase();
    const existing = await this.repo.findOne({ where: { maGV } });
    if (existing && existing.trangThai === 'HOAT_DONG') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRUNG_MA',
        message: `Mã giảng viên ${maGV} đã tồn tại`,
      });
    }
    if (dto.email?.trim()) {
      const emailTrung = await this.repo.findOne({
        where: { email: dto.email.trim(), trangThai: 'HOAT_DONG' },
      });
      if (emailTrung && emailTrung.maGV !== maGV) {
        throw new ConflictException({
          statusCode: 409,
          code: 'TRUNG_EMAIL',
          message: `Email ${dto.email.trim()} đã được sử dụng`,
        });
      }
    }
    await this.kiemTraKhoa(dto.maKhoa);
    let saved: GiangVien;
    if (existing) {
      Object.assign(existing, dto, {
        maGV,
        email: dto.email?.trim() || undefined,
        trangThai: 'HOAT_DONG',
      });
      saved = await this.repo.save(existing);
    } else {
      saved = await this.repo.save(
        this.repo.create({
          ...dto,
          maGV,
          email: dto.email?.trim() || undefined,
        }),
      );
    }
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'THEM_GIANG_VIEN',
      doiTuong: `GiangVien:${saved.maGV}`,
      correlationId,
    });
    return saved;
  }

  async importFromFile(
    file: Express.Multer.File,
    user?: CurrentUserPayload,
    correlationId?: string,
  ) {
    const rows = await docBangImport(file);
    const result = await chayImportDong(rows, async (row) => {
      const email = layGiaTriCot(row, ['email'], 2);
      const dto = plainToInstance(CreateGiangVienDto, {
        maGV: layGiaTriCot(row, ['magv'], 0),
        hoTen: layGiaTriCot(row, ['hoten'], 1),
        email: email || undefined,
        maKhoa: layGiaTriCot(row, ['makhoa'], 3),
      });
      const errs = await validate(dto);
      if (errs.length > 0) {
        const msgs = errs.flatMap((e) => Object.values(e.constraints || {}));
        throw new Error(msgs.join('; ') || 'Dữ liệu giảng viên không hợp lệ');
      }
      await this.create(dto, user, correlationId);
    });
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'IMPORT_GIANG_VIEN',
      doiTuong: `GiangVien:import(${result.success}/${result.success + result.failed})`,
      correlationId,
    });
    return result;
  }

  async findAll(q: QueryGiangVienDto) {
    const qb = this.repo.createQueryBuilder('gv');
    const tt = q.trangThai || 'HOAT_DONG';
    if (tt !== 'TAT_CA') {
      qb.where('gv.trangThai = :tt', { tt });
    }
    if (q.q) {
      qb.andWhere('(gv.hoTen LIKE :kw OR gv.maGV LIKE :kw)', {
        kw: `%${q.q}%`,
      });
    }
    if (q.maKhoa) qb.andWhere('gv.maKhoa = :k', { k: q.maKhoa });

    const [data, total] = await qb
      .orderBy('gv.maGV', 'ASC')
      .skip((q.page - 1) * q.size)
      .take(q.size)
      .getManyAndCount();

    return {
      data,
      page: q.page,
      size: q.size,
      total,
      totalPages: Math.ceil(total / q.size),
    };
  }

  async findOne(maGV: string): Promise<GiangVien> {
    const gv = await this.repo.findOne({ where: { maGV } });
    if (!gv) throw new NotFoundException(`Không tìm thấy giảng viên ${maGV}`);
    return gv;
  }

  private async dongBoEmailTaiKhoan(
    maDinhDanh: string,
    email: string | null | undefined,
    auth?: string,
  ): Promise<void> {
    const base = process.env.AUTH_URL || 'http://localhost:3004';
    try {
      await fetch(`${base}/tai-khoan/dong-bo-email`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(auth ? { Authorization: auth } : {}),
        },
        body: JSON.stringify({ maDinhDanh, email: email ?? null }),
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // Không chặn cập nhật hồ sơ nếu auth-service tạm thời không phản hồi
    }
  }

  async update(
    maGV: string,
    dto: UpdateGiangVienDto,
    auth?: string,
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<GiangVien> {
    const gv = await this.findOne(maGV);
    await this.kiemTraKhoa(dto.maKhoa);
    Object.assign(gv, dto);
    const saved = await this.repo.save(gv);
    if (dto.email !== undefined) {
      await this.dongBoEmailTaiKhoan(saved.maGV, saved.email, auth);
    }
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'SUA_GIANG_VIEN',
      doiTuong: `GiangVien:${saved.maGV}`,
      correlationId,
    });
    return saved;
  }

  async doiTrangThai(
    maGV: string,
    trangThai: 'HOAT_DONG' | 'NGUNG_HOAT_DONG',
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<GiangVien> {
    const gv = await this.repo.findOne({ where: { maGV } });
    if (!gv) {
      throw new NotFoundException(`Không tìm thấy giảng viên ${maGV}`);
    }
    gv.trangThai = trangThai;
    const saved = await this.repo.save(gv);
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'DOI_TRANG_THAI_GIANG_VIEN',
      doiTuong: `GiangVien:${saved.maGV}:${trangThai}`,
      correlationId,
    });
    return saved;
  }

  async remove(
    maGV: string,
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<{ message: string }> {
    const gv = await this.findOne(maGV);
    gv.trangThai = 'NGUNG_HOAT_DONG';
    await this.repo.save(gv);
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'XOA_GIANG_VIEN',
      doiTuong: `GiangVien:${gv.maGV}`,
      correlationId,
    });
    return { message: `Đã xóa giảng viên ${maGV}` };
  }
}
