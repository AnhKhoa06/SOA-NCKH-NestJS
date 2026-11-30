import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class ChuyenTrangThaiDto {
  @IsString()
  @IsNotEmpty({ message: 'Phải chọn trạng thái đích' })
  @MaxLength(30)
  trangThai: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  lyDo?: string;
}
