import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { DeTai } from './de-tai.entity';
import { DotDeTai } from './dot-de-tai.entity';
import { CreateDotDeTaiDto } from './dto/create-dot-de-tai.dto';
import { QueryDotDeTaiDto } from './dto/query-dot-de-tai.dto';
import { UpdateDotDeTaiDto } from './dto/update-dot-de-tai.dto';

interface MocThoiGianDot {
  ngayMoDangKy: Date;
  ngayDongDangKy: Date;
  hanTienDo: Date;
  hanTongKet: Date;
  ngayNghiemThu: Date;
}

@Injectable()
export class DotDeTaiService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @InjectRepository(DotDeTai)
    private readonly dotRepository: Repository<DotDeTai>,
    @InjectRepository(DeTai)
    private readonly deTaiRepository: Repository<DeTai>,
    private readonly dataSource: DataSource,
  ) {}

  onModuleInit() {
    // Quét chuyển trạng thái đợt định kỳ mỗi 60 giây (bù cho @nestjs/schedule khi chưa cài)
    this.timer = setInterval(() => {
      this.capNhatTrangThaiTuDong().catch(() => null);
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Kiểm tra 5 mốc thời gian phải tăng dần nghiêm ngặt (BR-18) */
  private kiemTraMocThoiGian(moc: MocThoiGianDot): void {
    const t = [
      moc.ngayMoDangKy.getTime(),
      moc.ngayDongDangKy.getTime(),
      moc.hanTienDo.getTime(),
      moc.hanTongKet.getTime(),
      moc.ngayNghiemThu.getTime(),
    ];

    if (t.some((ms) => Number.isNaN(ms))) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'MOC_THOI_GIAN_KHONG_HOP_LE',
        message: 'Mốc thời gian của đợt không hợp lệ',
      });
    }

    for (let i = 0; i < t.length - 1; i++) {
      if (t[i] >= t[i + 1]) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'MOC_THOI_GIAN_KHONG_HOP_LE',
          message:
            'Các mốc phải theo thứ tự: mở đăng ký < đóng đăng ký < hạn tiến độ < hạn tổng kết < nghiệm thu',
        });
      }
    }
  }

  private suyRaTrangThaiTheoThoiGian(mo: Date, dong: Date, now = Date.now()): string {
    if (now < mo.getTime()) return 'SAP_MO';
    if (now <= dong.getTime()) return 'DANG_MO';
    return 'DA_DONG';
  }

  private phatSuKienDot(_dot: DotDeTai): void {
    try {
      // TODO (A6 / sau khi Khoa hoàn thành libs/events): phát EV-14 (DotDeTaiThayDoi)
    } catch {
      // Không làm hỏng nghiệp vụ khi kênh sự kiện chưa sẵn sàng
    }
  }

  private dinhDangDot(dot: DotDeTai) {
    return {
      maDot: dot.maDot,
      tenDot: dot.tenDot,
      namHoc: dot.namHoc,
      ngayMoDangKy: new Date(dot.ngayMoDangKy).toISOString(),
      ngayDongDangKy: new Date(dot.ngayDongDangKy).toISOString(),
      hanTienDo: new Date(dot.hanTienDo).toISOString(),
      hanTongKet: new Date(dot.hanTongKet).toISOString(),
      ngayNghiemThu: new Date(dot.ngayNghiemThu).toISOString(),
      trangThai: dot.trangThai,
      ngayTao: dot.ngayTao ? new Date(dot.ngayTao).toISOString() : undefined,
      ngayCapNhat: dot.ngayCapNhat ? new Date(dot.ngayCapNhat).toISOString() : undefined,
    };
  }

  /** FR-25 (B1): Tạo đợt đề tài mới (QTV) */
  async create(dto: CreateDotDeTaiDto) {
    const moc: MocThoiGianDot = {
      ngayMoDangKy: new Date(dto.ngayMoDangKy),
      ngayDongDangKy: new Date(dto.ngayDongDangKy),
      hanTienDo: new Date(dto.hanTienDo),
      hanTongKet: new Date(dto.hanTongKet),
      ngayNghiemThu: new Date(dto.ngayNghiemThu),
    };
    this.kiemTraMocThoiGian(moc);

    const dot = this.dotRepository.create({
      tenDot: dto.tenDot.trim(),
      namHoc: dto.namHoc.trim(),
      ...moc,
      trangThai: this.suyRaTrangThaiTheoThoiGian(moc.ngayMoDangKy, moc.ngayDongDangKy),
    });

    const saved = await this.dotRepository.save(dot);
    this.phatSuKienDot(saved);
    return this.dinhDangDot(saved);
  }

  /** FR-25 (B1): Danh sách đợt đề tài có lọc và phân trang */
  async findAll(query: QueryDotDeTaiDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const size = Math.min(100, Math.max(1, Number(query.size ?? 20)));

    const qb = this.dotRepository.createQueryBuilder('dot');
    if (query.q?.trim()) {
      qb.andWhere('dot.tenDot LIKE :kw', { kw: `%${query.q.trim()}%` });
    }
    if (query.namHoc?.trim()) {
      qb.andWhere('dot.namHoc = :namHoc', { namHoc: query.namHoc.trim() });
    }
    if (query.trangThai?.trim()) {
      qb.andWhere('dot.trangThai = :trangThai', {
        trangThai: query.trangThai.trim().toUpperCase(),
      });
    }

    const [rows, total] = await qb
      .orderBy('dot.maDot', 'DESC')
      .skip((page - 1) * size)
      .take(size)
      .getManyAndCount();

    return {
      data: rows.map((r) => this.dinhDangDot(r)),
      page,
      size,
      total,
      totalPages: Math.ceil(total / size),
    };
  }

  private async timDot(id: number): Promise<DotDeTai> {
    const dot = await this.dotRepository.findOneBy({ maDot: id });
    if (!dot) {
      throw new NotFoundException(`Không tìm thấy đợt đề tài ${id}`);
    }
    return dot;
  }

  async findOne(id: number) {
    const dot = await this.timDot(id);
    return this.dinhDangDot(dot);
  }

  /** FR-25 (B1): Cập nhật đợt; cấm sửa mốc thời gian của đợt đã đóng (409) */
  async update(id: number, dto: UpdateDotDeTaiDto) {
    const dot = await this.timDot(id);
    const coSuaMoc =
      dto.ngayMoDangKy !== undefined ||
      dto.ngayDongDangKy !== undefined ||
      dto.hanTienDo !== undefined ||
      dto.hanTongKet !== undefined ||
      dto.ngayNghiemThu !== undefined;

    if (dot.trangThai === 'DA_DONG' && coSuaMoc) {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: 'Không thể sửa mốc thời gian của đợt đã đóng',
      });
    }

    const moc: MocThoiGianDot = {
      ngayMoDangKy: dto.ngayMoDangKy ? new Date(dto.ngayMoDangKy) : new Date(dot.ngayMoDangKy),
      ngayDongDangKy: dto.ngayDongDangKy
        ? new Date(dto.ngayDongDangKy)
        : new Date(dot.ngayDongDangKy),
      hanTienDo: dto.hanTienDo ? new Date(dto.hanTienDo) : new Date(dot.hanTienDo),
      hanTongKet: dto.hanTongKet ? new Date(dto.hanTongKet) : new Date(dot.hanTongKet),
      ngayNghiemThu: dto.ngayNghiemThu
        ? new Date(dto.ngayNghiemThu)
        : new Date(dot.ngayNghiemThu),
    };
    this.kiemTraMocThoiGian(moc);

    if (dto.tenDot !== undefined) dot.tenDot = dto.tenDot.trim();
    if (dto.namHoc !== undefined) dot.namHoc = dto.namHoc.trim();
    Object.assign(dot, moc);

    if (dot.trangThai !== 'DA_DONG') {
      dot.trangThai = this.suyRaTrangThaiTheoThoiGian(moc.ngayMoDangKy, moc.ngayDongDangKy);
    }

    const saved = await this.dotRepository.save(dot);
    this.phatSuKienDot(saved);
    return this.dinhDangDot(saved);
  }

  /** Đóng đợt và chuyển toàn bộ đề tài DANG_MO thuộc đợt sang DA_DONG trong cùng giao dịch (BR-15) */
  private async dongDotVaDeTai(dot: DotDeTai): Promise<DotDeTai> {
    return await this.dataSource.transaction(async (manager) => {
      dot.trangThai = 'DA_DONG';
      const savedDot = await manager.save(DotDeTai, dot);
      await manager.update(
        DeTai,
        { maDot: dot.maDot, trangThai: 'DANG_MO', daXoa: false },
        { trangThai: 'DA_DONG' },
      );
      return savedDot;
    });
  }

  /** FR-25 (B1): QTV đóng sớm đợt đề tài */
  async dong(id: number) {
    const dot = await this.timDot(id);
    if (dot.trangThai === 'DA_DONG') {
      throw new ConflictException({
        statusCode: 409,
        code: 'TRANG_THAI_KHONG_HOP_LE',
        message: 'Đợt đề tài đã ở trạng thái đóng',
      });
    }

    const saved = await this.dongDotVaDeTai(dot);
    this.phatSuKienDot(saved);
    return this.dinhDangDot(saved);
  }

  /** Chuyển trạng thái tự động SAP_MO -> DANG_MO -> DA_DONG theo mốc ngày */
  async capNhatTrangThaiTuDong(now = Date.now()): Promise<number> {
    const dots = await this.dotRepository
      .createQueryBuilder('dot')
      .where('dot.trangThai IN (:...tt)', { tt: ['SAP_MO', 'DANG_MO'] })
      .getMany();

    let daCapNhat = 0;
    for (const dot of dots) {
      const trangThaiMoi = this.suyRaTrangThaiTheoThoiGian(
        new Date(dot.ngayMoDangKy),
        new Date(dot.ngayDongDangKy),
        now,
      );
      if (trangThaiMoi === dot.trangThai) continue;

      if (trangThaiMoi === 'DA_DONG') {
        const saved = await this.dongDotVaDeTai(dot);
        this.phatSuKienDot(saved);
      } else {
        dot.trangThai = trangThaiMoi;
        const saved = await this.dotRepository.save(dot);
        this.phatSuKienDot(saved);
      }
      daCapNhat++;
    }
    return daCapNhat;
  }

  async remove(id: number): Promise<{ message: string }> {
    const dot = await this.timDot(id);
    const soDeTai = await this.deTaiRepository.count({ where: { maDot: id, daXoa: false } });
    if (soDeTai > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'DOT_DA_CO_DE_TAI',
        message: 'Không thể xóa đợt đã có đề tài',
      });
    }
    await this.dotRepository.remove(dot);
    return { message: `Đã xóa đợt đề tài ${id}` };
  }
}
