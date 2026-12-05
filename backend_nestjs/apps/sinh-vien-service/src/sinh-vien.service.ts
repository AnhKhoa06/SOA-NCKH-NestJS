import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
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

@Injectable()
export class SinhVienService {
  constructor(
    @InjectRepository(SinhVien)
    private readonly sinhVienRepository: Repository<SinhVien>,
    @InjectRepository(Nganh)
    private readonly nganhRepository: Repository<Nganh>,
  ) {}

  private async kiemTraNganh(maNganh?: string): Promise<void> {
    if (!maNganh) return;
    const nganh = await this.nganhRepository.findOne({ where: { maNganh } });
    if (!nganh || nganh.trangThai !== 'HOAT_DONG') {
      throw new NotFoundException(`Không tìm thấy ngành ${maNganh}`);
    }
  }

  // CREATE - Thêm sinh viên mới
  async create(data: CreateSinhVienDto): Promise<SinhVien> {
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
    if (existingStudent) {
      Object.assign(existingStudent, studentData, {
        email: data.email?.trim() || undefined,
        maSV,
        trangThai: 'HOAT_DONG',
      });
      return await this.sinhVienRepository.save(existingStudent);
    }
    const sinhVien = this.sinhVienRepository.create({
      ...studentData,
      email: data.email?.trim() || undefined,
      maSV,
    });
    return await this.sinhVienRepository.save(sinhVien);
  }

  async importFromExcel(file: Express.Multer.File) {
    const rows = await docBangImport(file);
    return chayImportDong(rows, async (row) => {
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

      await this.create(data);
    });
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
    return saved;
  }

  async doiTrangThai(
    maSV: string,
    trangThai: 'HOAT_DONG' | 'NGUNG_HOAT_DONG',
  ): Promise<SinhVien> {
    const sinhVien = await this.sinhVienRepository.findOne({ where: { maSV } });
    if (!sinhVien) {
      throw new NotFoundException(`Không tìm thấy sinh viên ${maSV}`);
    }
    sinhVien.trangThai = trangThai;
    return this.sinhVienRepository.save(sinhVien);
  }

  async remove(maSV: string): Promise<{ message: string }> {
    const sinhVien = await this.findOne(maSV);
    sinhVien.trangThai = 'NGUNG_HOAT_DONG';
    await this.sinhVienRepository.save(sinhVien);
    return { message: `Đã xóa sinh viên ${maSV}` };
  }
}
