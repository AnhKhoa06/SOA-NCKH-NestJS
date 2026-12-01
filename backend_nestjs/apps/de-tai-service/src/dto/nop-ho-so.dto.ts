import { IsIn, IsNotEmpty, IsString } from 'class-validator';

export const LOAI_HO_SO_HOP_LE = [
  'THUYET_MINH',
  'BAO_CAO_TIEN_DO',
  'BAO_CAO_TONG_KET',
] as const;

export class NopHoSoDto {
  @IsString()
  @IsNotEmpty({ message: 'Phải chọn loại hồ sơ' })
  @IsIn(LOAI_HO_SO_HOP_LE, {
    message: 'Loại hồ sơ phải là THUYET_MINH, BAO_CAO_TIEN_DO hoặc BAO_CAO_TONG_KET',
  })
  loai: string;
}
