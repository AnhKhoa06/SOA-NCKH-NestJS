import {
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class DiemTieuChiDto {
  @IsString()
  @IsNotEmpty({ message: 'Tiêu chí không được để trống' })
  @MaxLength(50)
  tieuChi: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'Điểm phải là số' })
  @Min(0, { message: 'Điểm tối thiểu là 0' })
  @Max(10, { message: 'Điểm tối đa là 10' })
  diem: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  nhanXet?: string;
}

export class ChamDiemDto {
  @IsArray({ message: 'Danh sách điểm phải là mảng' })
  @ArrayMinSize(1, { message: 'Phải có ít nhất một tiêu chí chấm điểm' })
  @ValidateNested({ each: true })
  @Type(() => DiemTieuChiDto)
  diems: DiemTieuChiDto[];
}
