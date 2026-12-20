import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Min } from 'class-validator';

export class QueryHoiDongDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'maDeTai phải là số nguyên' })
  @Min(1)
  maDeTai?: number;

  @IsOptional()
  @IsIn(['NHAP', 'DA_CHOT', 'DA_CHOT_DIEM'])
  trangThai?: 'NHAP' | 'DA_CHOT' | 'DA_CHOT_DIEM';
}
