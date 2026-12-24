import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import 'multer';
import type { CurrentUserPayload } from '@app/common';
import { SinhVien } from './sinh-vien.entity';
import { Nganh } from './nganh.entity';
import { CreateSinhVienDto } from './dto/create-sinh-vien.dto';
import { UpdateSinhVienDto } from './dto/update-sinh-vien.dto';
import { QuerySinhVienDto } from './dto/query-sinh-vien.dto';
import { chayImportDong, docBangImport, layGiaTriCot } from './import.util';
import { AcademicEventsService } from './academic-events.service';

@Injectable()
export class SinhVienService {
  constructor(
    @InjectRepository(SinhVien)
    private readonly sinhVienRepository: Repository<SinhVien>,
    @InjectRepository(Nganh)
    private readonly nganhRepository: Repository<Nganh>,
    @Optional()
    private readonly events?: AcademicEventsService,
  ) {}

  private async kiemTraNganh(maNganh?: string): Promise<void> {
    if (!maNganh) return;
    const nganh = await this.nganhRepository.findOne({ where: { maNganh } });
    if (!nganh || nganh.trangThai !== 'HOAT_DONG') {
      throw new NotFoundException(`Không tìm thấy ngành ${maNganh}`);
    }
  }

  // CREATE - Thêm sinh viên mới
  async create(
    data: CreateSinhVienDto,
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<SinhVien> {
    const maSV = (data.maSV?.trim() || data.MaSV?.trim() || '').toUpperCase();
    if (!maSV) {
      throw new BadRequestException('Mã sinh viên không được để trống');
    }

    const existingStudent = await this.sinhVienRepository.findOne({
      where: { maSV },
    });
    if (existingStudent && existingStudent.trangThai === 'HOAT_DONG') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRUNG_MA',
        message: `Mã sinh viên ${maSV} đã tồn tại`,
      });
    }
    if (data.email?.trim()) {
      const emailTrung = await this.sinhVienRepository.findOne({
        where: { email: data.email.trim(), trangThai: 'HOAT_DONG' },
      });
      if (emailTrung && emailTrung.maSV !== maSV) {
        throw new ConflictException({
          statusCode: 409,
          code: 'TRUNG_EMAIL',
          message: `Email ${data.email.trim()} đã được sử dụng`,
        });
      }
    }
    await this.kiemTraNganh(data.maNganh);
    const studentData = { ...data };
    delete studentData.maSV;
    delete studentData.MaSV;
    let saved: SinhVien;
    if (existingStudent) {
      Object.assign(existingStudent, studentData, {
        email: data.email?.trim() || undefined,
        maSV,
        trangThai: 'HOAT_DONG',
      });
      saved = await this.sinhVienRepository.save(existingStudent);
    } else {
      const sinhVien = this.sinhVienRepository.create({
        ...studentData,
        email: data.email?.trim() || undefined,
        maSV,
      });
      saved = await this.sinhVienRepository.save(sinhVien);
    }

    await this.events?.emitSinhVienThayDoi(saved, correlationId);
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'THEM_SINH_VIEN',
      doiTuong: `SinhVien:${saved.maSV}`,
      correlationId,
    });
    return saved;
  }

  async importFromExcel(
    file: Express.Multer.File,
    user?: CurrentUserPayload,
    correlationId?: string,
  ) {
    const rows = await docBangImport(file);
    const result = await chayImportDong(rows, async (row) => {
      const maSV = layGiaTriCot(row, ['masv'], 0);
      const hoTen = layGiaTriCot(row, ['hoten'], 1);
      const email = layGiaTriCot(row, ['email'], 2);
      const khoaHocRaw = layGiaTriCot(row, ['khoahoc', 'khoa'], -1);
      const lop = layGiaTriCot(row, ['lop'], 3);
      const maNganh = layGiaTriCot(row, ['manganh'], 4);
      const gpaText = layGiaTriCot(row, ['gpa'], 5);
      const khoaHoc =
        khoaHocRaw || lop?.match(/^(4[5-9])/)?.[1] || undefined;

      const data = plainToInstance(CreateSinhVienDto, {
        maSV,
        hoTen,
        email: email || undefined,
        khoaHoc,
        lop: lop || undefined,
        maNganh: maNganh || undefined,
        gpa: gpaText ? Number(gpaText) : undefined,
      });
      const validationErrors = await validate(data);
      if (validationErrors.length > 0) {
        const messages = validationErrors.flatMap((error) =>
          Object.values(error.constraints ?? {}),
        );
        throw new Error(messages.join('; ') || 'Dữ liệu sinh viên không hợp lệ');
      }

      await this.create(data, user, correlationId);
    });
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'IMPORT_SINH_VIEN',
      doiTuong: `SinhVien:import(${result.success}/${result.success + result.failed})`,
      correlationId,
    });
    return result;
  }

  async findAll(q: QuerySinhVienDto, user: CurrentUserPayload) {
    const rawIds = (q.maSV ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);

    if (rawIds.length > 100) {
      throw new BadRequestException('Chỉ được tra cứu tối đa 100 mã sinh viên');
    }

    const ids = rawIds;
    if (
      user.role === 'SV' &&
      (ids.length === 0 || ids.some((id) => id !== user.maDinhDanh))
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'KHONG_DU_QUYEN',
        message: 'Chỉ được xem hồ sơ của chính mình',
      });
    }

    const query = this.sinhVienRepository.createQueryBuilder('sv');
    const tt = q.trangThai || 'HOAT_DONG';
    if (ids.length > 0) {
      if (tt === 'TAT_CA') {
        query.where('sv.maSV IN (:...ids)', { ids });
      } else {
        query.where('sv.maSV IN (:...ids) AND sv.trangThai = :tt', {
          ids,
          tt,
        });
      }
    } else if (tt !== 'TAT_CA') {
      query.where('sv.trangThai = :tt', { tt });
    }

    if (q.q) {
      query.andWhere('(sv.hoTen LIKE :kw OR sv.maSV LIKE :kw)', {
        kw: `%${q.q}%`,
      });
    }
    if (q.maNganh) {
      query.andWhere('sv.maNganh = :maNganh', { maNganh: q.maNganh });
    }
    if (q.lop) {
      query.andWhere('sv.lop = :lop', { lop: q.lop });
    }

    const [data, total] = await query
      .orderBy('sv.maSV', 'ASC')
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

  // Danh bạ công khai nội bộ (chỉ mã SV, họ tên, lớp, ngành — không lộ email/GPA)
  async danhBa(maSVRaw?: string) {
    const ids = [
      ...new Set(
        String(maSVRaw ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ].slice(0, 100);
    if (!ids.length) return { data: [] };
    const rows = await this.sinhVienRepository
      .createQueryBuilder('sv')
      .select(['sv.maSV', 'sv.hoTen', 'sv.lop', 'sv.maNganh'])
      .where('sv.maSV IN (:...ids)', { ids })
      .getMany();
    return { data: rows };
  }

  // READ ONE - Lấy 1 sinh viên theo MaSV
  async findOne(maSV: string): Promise<SinhVien> {
    const sinhVien = await this.sinhVienRepository.findOne({
      where: { maSV },
    });

    if (!sinhVien || sinhVien.trangThai !== 'HOAT_DONG') {
      throw new NotFoundException(`Không tìm thấy sinh viên ${maSV}`);
    }

    return sinhVien;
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

  // UPDATE - Cập nhật thông tin sinh viên
  async update(
    maSV: string,
    data: UpdateSinhVienDto,
    auth?: string,
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<SinhVien> {
    const sinhVien = await this.findOne(maSV);
    await this.kiemTraNganh(data.maNganh);
    const updateData = { ...data };
    delete updateData.maSV;
    delete updateData.MaSV;
    Object.assign(sinhVien, updateData);
    const saved = await this.sinhVienRepository.save(sinhVien);
    if (data.email !== undefined) {
      await this.dongBoEmailTaiKhoan(saved.maSV, saved.email, auth);
    }
    await this.events?.emitSinhVienThayDoi(saved, correlationId);
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'SUA_SINH_VIEN',
      doiTuong: `SinhVien:${saved.maSV}`,
      correlationId,
    });
    return saved;
  }

  async doiTrangThai(
    maSV: string,
    trangThai: 'HOAT_DONG' | 'NGUNG_HOAT_DONG',
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<SinhVien> {
    const sinhVien = await this.sinhVienRepository.findOne({ where: { maSV } });
    if (!sinhVien) {
      throw new NotFoundException(`Không tìm thấy sinh viên ${maSV}`);
    }
    sinhVien.trangThai = trangThai;
    const saved = await this.sinhVienRepository.save(sinhVien);
    await this.events?.emitSinhVienThayDoi(saved, correlationId);
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'DOI_TRANG_THAI_SINH_VIEN',
      doiTuong: `SinhVien:${saved.maSV}:${trangThai}`,
      correlationId,
    });
    return saved;
  }

  async remove(
    maSV: string,
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<{ message: string }> {
    const sinhVien = await this.findOne(maSV);
    sinhVien.trangThai = 'NGUNG_HOAT_DONG';
    const saved = await this.sinhVienRepository.save(sinhVien);
    await this.events?.emitSinhVienThayDoi(saved, correlationId);
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'XOA_SINH_VIEN',
      doiTuong: `SinhVien:${saved.maSV}`,
      correlationId,
    });
    return { message: `Đã xóa sinh viên ${maSV}` };
  }
}
