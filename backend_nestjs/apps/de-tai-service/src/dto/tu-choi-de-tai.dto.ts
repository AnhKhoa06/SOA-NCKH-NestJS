import { IsOptional, IsString, MaxLength } from 'class-validator';

export class TuChoiDeTaiDto {
  // Kiểm tra rỗng trong service để trả đúng mã THIEU_LY_DO
  @IsOptional()
  @IsString()
  @MaxLength(500)
  lyDo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  lyDoTuChoi?: string;
}
