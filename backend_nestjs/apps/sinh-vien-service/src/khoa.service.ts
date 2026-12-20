import {
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Like, Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import 'multer';
import type { CurrentUserPayload } from '@app/common';
import { Khoa } from './khoa.entity';
import { Nganh } from './nganh.entity';
import { GiangVien } from './giang-vien.entity';
import { CreateKhoaDto } from './dto/create-khoa.dto';
import { UpdateKhoaDto } from './dto/update-khoa.dto';
import { QueryKhoaDto } from './dto/query-khoa.dto';
import { chayImportDong, docBangImport, layGiaTriCot } from './import.util';
import { AcademicEventsService } from './academic-events.service';

@Injectable()
export class KhoaService {
  constructor(
    @InjectRepository(Khoa) private readonly repo: Repository<Khoa>,
    @InjectRepository(Nganh) private readonly nganhRepo: Repository<Nganh>,
    @InjectRepository(GiangVien)
    private readonly gvRepo: Repository<GiangVien>,
    @Optional() private readonly events?: AcademicEventsService,
  ) {}

  async create(
    dto: CreateKhoaDto,
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<Khoa> {
    const existing = await this.repo.findOne({ where: { maKhoa: dto.maKhoa } });
    let saved: Khoa;
    if (existing) {
      if (existing.trangThai === 'HOAT_DONG') {
        throw new ConflictException({
          statusCode: 409,
          code: 'TRUNG_MA',
          message: `Mã khoa ${dto.maKhoa} đã tồn tại`,
        });
      }
      // Nếu khoa đã bị xóa mềm (NGUNG_HOAT_DONG), khôi phục và cập nhật lại thông tin mới
      Object.assign(existing, dto, { trangThai: 'HOAT_DONG' });
      saved = await this.repo.save(existing);
    } else {
      saved = await this.repo.save(this.repo.create(dto));
    }
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'THEM_KHOA',
      doiTuong: `Khoa:${saved.maKhoa}`,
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
      const dto = plainToInstance(CreateKhoaDto, {
        maKhoa: layGiaTriCot(row, ['makhoa'], 0),
        tenKhoa: layGiaTriCot(row, ['tenkhoa'], 1),
      });
      const errs = await validate(dto);
      if (errs.length > 0) {
        const msgs = errs.flatMap((e) => Object.values(e.constraints || {}));
        throw new Error(msgs.join('; ') || 'Dữ liệu khoa không hợp lệ');
      }
      await this.create(dto, user, correlationId);
    });
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'IMPORT_KHOA',
      doiTuong: `Khoa:import(${result.success}/${result.success + result.failed})`,
      correlationId,
    });
    return result;
  }

  async findAll(q: QueryKhoaDto) {
    const base = { trangThai: 'HOAT_DONG' };
    const where = q.q
      ? [
          { ...base, tenKhoa: Like(`%${q.q}%`) },
          { ...base, maKhoa: Like(`%${q.q}%`) },
        ]
      : base;
    const [data, total] = await this.repo.findAndCount({
      where,
      order: { maKhoa: 'ASC' },
      skip: (q.page - 1) * q.size,
      take: q.size,
    });
    return {
      data,
      page: q.page,
      size: q.size,
      total,
      totalPages: Math.ceil(total / q.size),
    };
  }

  async findOne(maKhoa: string): Promise<Khoa> {
    const khoa = await this.repo.findOne({ where: { maKhoa } });
    if (!khoa || khoa.trangThai !== 'HOAT_DONG') {
      throw new NotFoundException(`Không tìm thấy khoa ${maKhoa}`);
    }
    return khoa;
  }

  async update(
    maKhoa: string,
    dto: UpdateKhoaDto,
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<Khoa> {
    const khoa = await this.findOne(maKhoa);
    Object.assign(khoa, dto);
    const saved = await this.repo.save(khoa);
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'SUA_KHOA',
      doiTuong: `Khoa:${saved.maKhoa}`,
      correlationId,
    });
    return saved;
  }

  async remove(
    maKhoa: string,
    user?: CurrentUserPayload,
    correlationId?: string,
  ): Promise<{ message: string }> {
    const khoa = await this.findOne(maKhoa);
    const soNganh = await this.nganhRepo.count({
      where: { maKhoa, trangThai: 'HOAT_DONG' },
    });
    const soGV = await this.gvRepo.count({
      where: { maKhoa, trangThai: 'HOAT_DONG' },
    });
    if (soNganh > 0 || soGV > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'KHOA_CON_DU_LIEU',
        message: `Không thể xóa: khoa còn ${soNganh} ngành và ${soGV} giảng viên đang hoạt động`,
      });
    }
    khoa.trangThai = 'NGUNG_HOAT_DONG';
    await this.repo.save(khoa);
    await this.events?.emitThaoTacQuanTrong({
      user,
      hanhDong: 'XOA_KHOA',
      doiTuong: `Khoa:${khoa.maKhoa}`,
      correlationId,
    });
    return { message: `Đã xóa khoa ${maKhoa}` };
  }
}
