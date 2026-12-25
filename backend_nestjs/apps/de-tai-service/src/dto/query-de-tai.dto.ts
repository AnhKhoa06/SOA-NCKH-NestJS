import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class QueryDeTaiDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  tuKhoa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  maNganh?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  maGV?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  trangThai?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  tinhTrangHan?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maDot?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  namHoc?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  size?: number = 20;
}
