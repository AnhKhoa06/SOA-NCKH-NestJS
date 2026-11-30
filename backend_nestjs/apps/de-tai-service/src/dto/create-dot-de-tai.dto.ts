import { IsDateString, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateDotDeTaiDto {
  @IsString()
  @IsNotEmpty({ message: 'Tên đợt không được để trống' })
  @MaxLength(100)
  tenDot: string;

  @IsString()
  @IsNotEmpty({ message: 'Năm học không được để trống' })
  @MaxLength(20)
  namHoc: string;

  @IsDateString({}, { message: 'Ngày mở đăng ký phải đúng định dạng ISO 8601' })
  ngayMoDangKy: string;

  @IsDateString({}, { message: 'Ngày đóng đăng ký phải đúng định dạng ISO 8601' })
  ngayDongDangKy: string;

  @IsDateString({}, { message: 'Hạn báo cáo tiến độ phải đúng định dạng ISO 8601' })
  hanTienDo: string;

  @IsDateString({}, { message: 'Hạn báo cáo tổng kết phải đúng định dạng ISO 8601' })
  hanTongKet: string;

  @IsDateString({}, { message: 'Ngày nghiệm thu phải đúng định dạng ISO 8601' })
  ngayNghiemThu: string;
}
