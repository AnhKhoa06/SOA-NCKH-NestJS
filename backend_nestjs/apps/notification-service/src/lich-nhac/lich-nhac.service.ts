import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { LichNhac } from './lich-nhac.entity';
import { ThongBao } from '../thong-bao/thong-bao.entity';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

@Injectable()
export class LichNhacService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LichNhacService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @InjectRepository(LichNhac)
    private readonly lichNhacRepo: Repository<LichNhac>,
    @InjectRepository(ThongBao)
    private readonly thongBaoRepo: Repository<ThongBao>,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.quetVaGuiNhacHan();
    }, ONE_HOUR_MS);
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private getRemindDays(): number[] {
    const raw = this.config.get<string>('REMIND_DAYS') || '3,1';
    const days = raw
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    return days.length > 0 ? days : [3, 1];
  }

  /**
   * Tạo lịch nhắc cho danh sách người nhận ở các mốc REMIND_DAYS (BR-24: mỗi mốc & mỗi người chỉ 1 lần).
   */
  async taoLichNhac(
    danhSachNguoiNhan: string[],
    loai: string,
    maDoiTuong: string,
    hanChot: Date,
  ): Promise<void> {
    if (!hanChot || Number.isNaN(hanChot.getTime())) return;
    const mocList = this.getRemindDays();
    const uniqueUsers = Array.from(
      new Set(danhSachNguoiNhan.filter((u) => Boolean(u && u.trim()))),
    );

    for (const maNguoiNhan of uniqueUsers) {
      for (const mocNgay of mocList) {
        const thoiDiemGui = new Date(hanChot.getTime() - mocNgay * ONE_DAY_MS);
        try {
          await this.lichNhacRepo.insert({
            maNguoiNhan,
            loai,
            maDoiTuong,
            thoiDiemGui,
            mocNgay,
            daGui: false,
            daHuy: false,
          });
        } catch (err: any) {
          // Bỏ qua nếu trùng khóa duy nhất uq_nhac (BR-24)
          if (err?.code !== 'ER_DUP_ENTRY') {
            this.logger.warn(
              `Lỗi tạo lịch nhắc (${maNguoiNhan}, ${loai}, ${maDoiTuong}): ${err?.message}`,
            );
          }
        }
      }
    }
  }

  /**
   * Hủy các lịch nhắc chưa gửi của một đối tượng (EV-17 hoặc khi đổi mốc đợt).
   */
  async huyLichNhac(loai: string, maDoiTuong: string): Promise<void> {
    await this.lichNhacRepo.update(
      { loai, maDoiTuong, daGui: false, daHuy: false },
      { daHuy: true },
    );
  }

  /**
   * Cập nhật lại lịch nhắc khi mốc của đợt thay đổi (EV-14): hủy lịch chưa gửi cũ và tạo lại.
   */
  async capNhatLichNhac(
    danhSachNguoiNhan: string[],
    loai: string,
    maDoiTuong: string,
    hanChotMoi: Date,
  ): Promise<void> {
    await this.lichNhacRepo.delete({
      loai,
      maDoiTuong,
      daGui: false,
    });
    await this.taoLichNhac(danhSachNguoiNhan, loai, maDoiTuong, hanChotMoi);
  }

  /**
   * Quét các lịch nhắc đến hạn (chưa gửi, chưa hủy) và tạo ThongBao.
   */
  async quetVaGuiNhacHan(now = new Date()): Promise<number> {
    const denHan = await this.lichNhacRepo.find({
      where: {
        daGui: false,
        daHuy: false,
        thoiDiemGui: LessThanOrEqual(now),
      },
    });

    let count = 0;
    for (const item of denHan) {
      const maSuKien = `REMIND-${item.idLichNhac}`;
      try {
        await this.thongBaoRepo.insert({
          maNguoiNhan: item.maNguoiNhan,
          vaiTroNhan: null,
          loai: 'NHAC_HAN',
          tieuDe: `Nhắc hạn ${item.loai === 'HOI_DONG' ? 'họp hội đồng' : 'nộp báo cáo'} (còn ${item.mocNgay} ngày)`,
          noiDung: `Đối tượng ${item.maDoiTuong} sắp đến hạn sau ${item.mocNgay} ngày.`,
          daDoc: false,
          maSuKien,
        });
      } catch (err: any) {
        if (err?.code !== 'ER_DUP_ENTRY') {
          this.logger.warn(`Lỗi tạo thông báo nhắc hạn: ${err?.message}`);
        }
      }

      await this.lichNhacRepo.update(
        { idLichNhac: item.idLichNhac },
        { daGui: true },
      );
      count++;
    }
    return count;
  }
}
