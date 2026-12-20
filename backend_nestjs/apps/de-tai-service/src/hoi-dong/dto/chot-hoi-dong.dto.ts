import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class ChotHoiDongDto {
  @IsOptional()
  @IsDateString({}, { message: 'Ngày họp phải đúng định dạng ISO 8601' })
  ngayHop?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  diaDiem?: string;
}
