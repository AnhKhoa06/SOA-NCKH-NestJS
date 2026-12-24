import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateDeTaiDto {
  @IsString()
  @IsNotEmpty({ message: 'Tên đề tài không được để trống' })
  @MaxLength(255)
  tenDeTai: string;

  @IsOptional()
  @IsString()
  moTa?: string;

  @IsOptional()
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value.map((v) => String(v).trim()).filter(Boolean).join(', ')
      : value,
  )
  @IsString()
  @MaxLength(500)
  tuKhoa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  maGV?: string;

  @IsOptional()
  @IsString()
  giangVienHuongDan?: string;

  @IsString()
  @IsNotEmpty({ message: 'Phải chọn mã ngành' })
  @MaxLength(20)
  maNganh: string;

  @Type(() => Number)
  @IsInt({ message: 'Mã đợt phải là số nguyên' })
  @Min(1)
  maDot: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'GPA yêu cầu không hợp lệ' })
  @Min(0, { message: 'GPA yêu cầu phải từ 0 đến 4.0' })
  @Max(4, { message: 'GPA yêu cầu phải từ 0 đến 4.0' })
  gpaYeuCau?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Chỉ tiêu phải là số nguyên từ 1 trở lên' })
  @Min(1, { message: 'Chỉ tiêu phải là số nguyên từ 1 trở lên' })
  chiTieu?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Số lượng tối đa phải là số nguyên từ 1 trở lên' })
  @Min(1, { message: 'Số lượng tối đa phải là số nguyên từ 1 trở lên' })
  soLuongToiDa?: number;

  @IsOptional()
  @IsDateString({}, { message: 'Ngày bắt đầu thực hiện không hợp lệ' })
  ngayBatDauThucHien?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Hạn báo cáo tiến độ không hợp lệ' })
  hanBaoCaoTienDo?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Hạn kết thúc / nghiệm thu không hợp lệ' })
  hanKetThuc?: string;
}
