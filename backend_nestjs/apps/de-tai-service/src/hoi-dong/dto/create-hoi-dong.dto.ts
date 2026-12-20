import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export const VAI_TRO_HOI_DONG = [
  'CHU_TICH',
  'THU_KY',
  'PHAN_BIEN',
  'UY_VIEN',
] as const;

export class ThanhVienDto {
  @IsString()
  @IsNotEmpty({ message: 'Mã giảng viên không được để trống' })
  @MaxLength(20)
  maGV: string;

  @IsString()
  @IsNotEmpty({ message: 'Vai trò thành viên không được để trống' })
  @IsIn(VAI_TRO_HOI_DONG, {
    message: 'Vai trò phải là CHU_TICH, THU_KY, PHAN_BIEN hoặc UY_VIEN',
  })
  vaiTro: string;
}

export class CreateHoiDongDto {
  @IsString()
  @IsNotEmpty({ message: 'Tên hội đồng không được để trống' })
  @MaxLength(255)
  tenHoiDong: string;

  @Type(() => Number)
  @IsInt({ message: 'Mã đề tài phải là số nguyên' })
  @Min(1)
  maDeTai: number;

  @IsOptional()
  @IsDateString({}, { message: 'Ngày họp phải đúng định dạng ISO 8601' })
  ngayHop?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  diaDiem?: string;

  @IsArray({ message: 'Danh sách thành viên phải là mảng' })
  @ArrayMinSize(1, { message: 'Phải có ít nhất một thành viên' })
  @ValidateNested({ each: true })
  @Type(() => ThanhVienDto)
  thanhViens: ThanhVienDto[];

  @IsOptional()
  @IsBoolean()
  xacNhanNgoaiLe?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  lyDoNgoaiLe?: string;
}
