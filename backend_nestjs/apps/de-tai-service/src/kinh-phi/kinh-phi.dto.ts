import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const NHOM_CHI_HOP_LE = ['NGAY_CONG', 'VAT_TU', 'IN_AN', 'KHAC'] as const;
export const TRANG_THAI_KINH_PHI = [
  'CHUA_DUYET',
  'DA_DUYET_DU_TOAN',
  'DA_TAM_UNG',
  'DA_QUYET_TOAN',
] as const;

export class MucChiItemDto {
  @IsString()
  @IsIn(NHOM_CHI_HOP_LE, {
    message: 'Nhóm chi phải thuộc NGAY_CONG, VAT_TU, IN_AN hoặc KHAC',
  })
  nhomChi: string;

  @IsString()
  @IsNotEmpty({ message: 'Nội dung mục chi không được để trống' })
  @MaxLength(255)
  noiDung: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  nguoiThucHien?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.5, { message: 'Số lượng / ngày công phải lớn hơn 0' })
  @Max(1000)
  soLuong: number;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  donViTinh?: string;

  @Type(() => Number)
  @IsInt({ message: 'Đơn giá phải là số nguyên (VNĐ)' })
  @Min(1000, { message: 'Đơn giá phải từ 1.000 VNĐ trở lên' })
  @Max(50_000_000)
  donGia: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  ghiChu?: string;
}

export class UpsertKinhPhiDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(500_000)
  @Max(50_000_000)
  dinhMucToiDa?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  maSVDaiDien?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  tenSVDaiDien?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  ghiChu?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Dự toán kinh phí phải có ít nhất 1 mục chi' })
  @ValidateNested({ each: true })
  @Type(() => MucChiItemDto)
  mucChis: MucChiItemDto[];
}

export class ChuyenTrangThaiKinhPhiDto {
  @IsString()
  @IsIn(TRANG_THAI_KINH_PHI, {
    message:
      'Trạng thái phải là CHUA_DUYET, DA_DUYET_DU_TOAN, DA_TAM_UNG hoặc DA_QUYET_TOAN',
  })
  trangThai: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  soTienDaCap?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  ghiChu?: string;
}
