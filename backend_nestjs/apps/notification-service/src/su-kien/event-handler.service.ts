import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SuKienDaXuLy } from './su-kien-da-xu-ly.entity';
import { ThongBao } from '../thong-bao/thong-bao.entity';
import { NhatKy } from '../nhat-ky/nhat-ky.entity';
import { EmailService } from '../email/email.service';
import { LichNhacService } from '../lich-nhac/lich-nhac.service';

export interface DomainEvent {
  eventId: string;
  eventType: string;
  version?: number;
  occurredAt?: string;
  producer?: string;
  correlationId?: string;
  data: Record<string, any>;
}

@Injectable()
export class EventHandlerService {
  private readonly logger = new Logger(EventHandlerService.name);

  constructor(
    @InjectRepository(SuKienDaXuLy)
    private readonly suKienRepo: Repository<SuKienDaXuLy>,
    @InjectRepository(ThongBao)
    private readonly thongBaoRepo: Repository<ThongBao>,
    @InjectRepository(NhatKy)
    private readonly nhatKyRepo: Repository<NhatKy>,
    private readonly emailService: EmailService,
    private readonly lichNhacService: LichNhacService,
  ) {}

  async handleEvent(
    event: DomainEvent,
  ): Promise<{ status: 'processed' | 'duplicate' | 'ignored'; eventId: string }> {
    const { eventId, eventType, data = {} } = event;
    if (!eventId || !eventType) {
      return { status: 'ignored', eventId: eventId || '' };
    }

    const existed = await this.suKienRepo.findOne({ where: { eventId } });
    if (existed) {
      return { status: 'duplicate', eventId };
    }

    await this.suKienRepo.insert({ eventId });

    switch (eventType) {
      case 'DangKyDuocTao':
        await this.taoThongBao({
          maNguoiNhan: data.maGV,
          loai: eventType,
          tieuDe: 'Có đăng ký đề tài mới',
          noiDung: `Sinh viên ${data.maSV || ''} đã đăng ký đề tài ${data.tenDeTai || data.maDeTai || ''}.`,
          maSuKien: eventId,
          email: data.emailGV,
        });
        break;

      case 'DangKyDuocDuyet':
        await this.taoThongBao({
          maNguoiNhan: data.maSV,
          loai: eventType,
          tieuDe: 'Đăng ký đề tài được duyệt',
          noiDung: `Đăng ký đề tài ${data.tenDeTai || data.maDeTai || ''} của bạn đã được duyệt.`,
          maSuKien: eventId,
          email: data.emailSV,
        });
        break;

      case 'DangKyBiTuChoi':
        await this.taoThongBao({
          maNguoiNhan: data.maSV,
          loai: eventType,
          tieuDe: 'Đăng ký đề tài bị từ chối',
          noiDung: `Đăng ký đề tài ${data.tenDeTai || data.maDeTai || ''} bị từ chối. Lý do: ${data.lyDo || 'Không có'}.`,
          maSuKien: eventId,
          email: data.emailSV,
        });
        break;

      case 'DeTaiDuocDeXuat':
        await this.taoThongBao({
          vaiTroNhan: 'QTV',
          loai: eventType,
          tieuDe: 'Có đề tài mới được đề xuất',
          noiDung: `Giảng viên ${data.maGV || ''} vừa đề xuất đề tài "${data.tenDeTai || data.maDeTai || ''}".`,
          maSuKien: eventId,
        });
        break;

      case 'DeTaiDuocDuyet':
        await this.taoThongBao({
          maNguoiNhan: data.maGV,
          loai: eventType,
          tieuDe: 'Đề tài đã được duyệt',
          noiDung: `Đề tài "${data.tenDeTai || data.maDeTai || ''}" đã được phê duyệt.`,
          maSuKien: eventId,
          email: data.emailGV,
        });
        break;

      case 'DeTaiBiTuChoi':
        await this.taoThongBao({
          maNguoiNhan: data.maGV,
          loai: eventType,
          tieuDe: 'Đề tài bị từ chối',
          noiDung: `Đề tài "${data.tenDeTai || data.maDeTai || ''}" bị từ chối. Lý do: ${data.lyDo || 'Không có'}.`,
          maSuKien: eventId,
          email: data.emailGV,
        });
        break;

      case 'KetQuaKiemTraTrung':
        if (data.mucTrung === 'CAO') {
          await this.taoThongBao({
            vaiTroNhan: 'QTV',
            loai: eventType,
            tieuDe: 'Cảnh báo đề tài trùng lặp mức CAO',
            noiDung: `Đề tài ${data.maDeTai || ''} có mức độ trùng lặp CAO (${data.tiLeTrung ?? ''}%).`,
            maSuKien: eventId,
          });
        }
        break;

      case 'TrangThaiTaiKhoanThayDoi':
        await this.taoThongBao({
          maNguoiNhan: data.maDinhDanh || String(data.taiKhoanId || ''),
          loai: eventType,
          tieuDe: 'Trạng thái tài khoản thay đổi',
          noiDung: `Tài khoản của bạn đã chuyển sang trạng thái: ${data.trangThaiMoi || ''}.`,
          maSuKien: eventId,
          email: data.email,
        });
        break;

      case 'HoiDongDuocLap': {
        const nguoiLienQuan: string[] = [
          ...(Array.isArray(data.thanhVien) ? data.thanhVien : []),
          ...(data.maGV ? [data.maGV] : []),
        ];
        for (const maNguoiNhan of Array.from(new Set(nguoiLienQuan))) {
          await this.taoThongBao({
            maNguoiNhan,
            loai: eventType,
            tieuDe: 'Hội đồng nghiệm thu đã được thành lập',
            noiDung: `Bạn có lịch tham gia hội đồng ${data.maHoiDong || ''} cho đề tài ${data.maDeTai || ''}.`,
            maSuKien: eventId,
          });
        }
        if (data.ngayHop) {
          await this.lichNhacService.taoLichNhac(
            nguoiLienQuan,
            'HOI_DONG',
            String(data.maHoiDong || data.maDeTai || ''),
            new Date(data.ngayHop),
          );
        }
        break;
      }

      case 'KetQuaNghiemThu': {
        const nguoiLienQuan: string[] = [
          ...(data.maGV ? [data.maGV] : []),
          ...(data.maSV ? [data.maSV] : []),
        ];
        for (const maNguoiNhan of Array.from(new Set(nguoiLienQuan))) {
          await this.taoThongBao({
            maNguoiNhan,
            loai: eventType,
            tieuDe: 'Có kết quả nghiệm thu đề tài',
            noiDung: `Đề tài ${data.maDeTai || ''} đã có kết quả nghiệm thu: ${data.ketQua || ''} (${data.diem ?? ''} điểm).`,
            maSuKien: eventId,
          });
        }
        break;
      }

      case 'HoSoDuocNop': {
        if (data.maGV) {
          await this.taoThongBao({
            maNguoiNhan: data.maGV,
            loai: eventType,
            tieuDe: 'Sinh viên đã nộp hồ sơ nghiệm thu',
            noiDung: `Hồ sơ đề tài ${data.maDeTai || ''} đã được nộp.`,
            maSuKien: eventId,
          });
        }
        await this.taoThongBao({
          vaiTroNhan: 'QTV',
          loai: eventType,
          tieuDe: 'Có hồ sơ nghiệm thu mới được nộp',
          noiDung: `Hồ sơ đề tài ${data.maDeTai || ''} đã được nộp.`,
          maSuKien: eventId,
        });
        await this.lichNhacService.huyLichNhac(
          'NOP_BAO_CAO',
          String(data.maDeTai || data.maDot || ''),
        );
        break;
      }

      case 'DotDeTaiThayDoi': {
        const hanNop = data.hanNopBaoCao ? new Date(data.hanNopBaoCao) : null;
        const danhSach: string[] = Array.isArray(data.nguoiNhan)
          ? data.nguoiNhan
          : [];
        if (hanNop && danhSach.length > 0) {
          await this.lichNhacService.capNhatLichNhac(
            danhSach,
            'NOP_BAO_CAO',
            String(data.maDot || ''),
            hanNop,
          );
        }
        break;
      }

      case 'ThaoTacQuanTrong': {
        try {
          await this.nhatKyRepo.insert({
            thoiDiem: event.occurredAt ? new Date(event.occurredAt) : new Date(),
            nguoiThucHien: data.nguoiThucHien || null,
            vaiTro: data.vaiTro || null,
            hanhDong: data.hanhDong || 'UNKNOWN',
            doiTuong: data.doiTuong || null,
            ketQua: data.ketQua || 'THANH_CONG',
            diaChiIp: data.diaChiIp || null,
            maSuKien: eventId,
          });
        } catch (err: any) {
          if (err?.code !== 'ER_DUP_ENTRY') {
            this.logger.warn(`Lỗi ghi nhật ký: ${err?.message}`);
          }
        }
        break;
      }

      default:
        this.logger.debug(`Bỏ qua sự kiện không xử lý: ${eventType}`);
        return { status: 'ignored', eventId };
    }

    return { status: 'processed', eventId };
  }

  private async taoThongBao(params: {
    maNguoiNhan?: string | null;
    vaiTroNhan?: string | null;
    loai: string;
    tieuDe: string;
    noiDung: string;
    maSuKien: string;
    email?: string;
  }) {
    if (!params.maNguoiNhan && !params.vaiTroNhan) return;
    try {
      await this.thongBaoRepo.insert({
        maNguoiNhan: params.maNguoiNhan || null,
        vaiTroNhan: params.vaiTroNhan || null,
        loai: params.loai,
        tieuDe: params.tieuDe,
        noiDung: params.noiDung,
        daDoc: false,
        maSuKien: params.maSuKien,
      });
    } catch (err: any) {
      if (err?.code !== 'ER_DUP_ENTRY') {
        this.logger.warn(`Lỗi tạo thông báo: ${err?.message}`);
      }
      return;
    }

    if (params.email) {
      void this.emailService.sendMail(
        params.email,
        params.tieuDe,
        params.noiDung,
      );
    }
  }
}
