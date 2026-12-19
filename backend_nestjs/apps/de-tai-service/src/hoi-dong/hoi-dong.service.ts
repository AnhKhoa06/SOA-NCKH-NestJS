import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DeTai } from '../de-tai.entity';
import { CreateHoiDongDto } from './dto/create-hoi-dong.dto';
import { HoiDong } from './hoi-dong.entity';
import { ThanhVienHoiDong } from './thanh-vien-hoi-dong.entity';

@Injectable()
export class HoiDongService {
  constructor(
    @InjectRepository(HoiDong) private readonly repo: Repository<HoiDong>,
    @InjectRepository(ThanhVienHoiDong)
    private readonly tvRepo: Repository<ThanhVienHoiDong>,
    @InjectRepository(DeTai) private readonly deTaiRepo: Repository<DeTai>,
  ) {}

  private async kiemTraDeTaiVaXungDot(dto: CreateHoiDongDto): Promise<void> {
    const deTai = await this.deTaiRepo.findOne({
      where: { maDeTai: dto.maDeTai },
    });
    if (!deTai) throw new NotFoundException('Không tìm thấy đề tài');

    const gvhdMa = (deTai.maGV || '').trim().toUpperCase();
    const gvhdTen = (deTai.giangVienHuongDan || '').trim().toUpperCase();
    const hasConflict = dto.thanhViens.some((tv) => {
      const code = (tv.maGV || '').trim().toUpperCase();
      return (gvhdMa && code === gvhdMa) || (gvhdTen && code === gvhdTen);
    });
    if (hasConflict) {
      throw new BadRequestException(
        'Xung đột lợi ích: Giảng viên hướng dẫn không được làm thành viên hội đồng của đề tài này',
      );
    }
  }

  async create(dto: CreateHoiDongDto): Promise<HoiDong> {
    await this.kiemTraDeTaiVaXungDot(dto);
    const hoiDong = this.repo.create(dto);
    return this.repo.save(hoiDong);
  }

  async findAll(): Promise<HoiDong[]> {
    return this.repo.find({
      relations: { thanhViens: true },
      order: { maHoiDong: 'DESC' },
    });
  }

  async update(id: number, dto: CreateHoiDongDto): Promise<HoiDong> {
    const existing = await this.repo.findOne({
      where: { maHoiDong: id },
      relations: { thanhViens: true },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy hội đồng');

    await this.kiemTraDeTaiVaXungDot(dto);

    await this.tvRepo.delete({ maHoiDong: id });
    existing.tenHoiDong = dto.tenHoiDong.trim();
    existing.maDeTai = dto.maDeTai;
    existing.thanhViens = dto.thanhViens.map((tv) =>
      this.tvRepo.create({
        maHoiDong: id,
        maGV: tv.maGV.trim().toUpperCase(),
        vaiTro: tv.vaiTro.trim().toUpperCase(),
      }),
    );
    return this.repo.save(existing);
  }

  async remove(id: number): Promise<{ message: string; maHoiDong: number }> {
    const existing = await this.repo.findOne({ where: { maHoiDong: id } });
    if (!existing) throw new NotFoundException('Không tìm thấy hội đồng');
    await this.repo.delete({ maHoiDong: id });
    return { message: 'Đã xóa hội đồng thành công', maHoiDong: id };
  }
}
