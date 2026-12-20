import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import type { ThanhVienHoiDong } from './thanh-vien-hoi-dong.entity';
import type { DiemNghiemThu } from './diem-nghiem-thu.entity';

export type TrangThaiHoiDong = 'NHAP' | 'DA_CHOT' | 'DA_CHOT_DIEM';
export type KetLuanNghiemThu = 'DAT' | 'CHUA_DAT';

@Entity('HoiDong')
export class HoiDong {
  @PrimaryGeneratedColumn({ name: 'MaHoiDong' })
  maHoiDong: number;

  @Column({ name: 'TenHoiDong', type: 'varchar', length: 255 })
  tenHoiDong: string;

  @Column({ name: 'MaDeTai' })
  maDeTai: number;

  @Column({ name: 'NgayThanhLap', type: 'date', nullable: true })
  ngayThanhLap: Date | null;

  @Column({ name: 'NgayHop', type: 'datetime', nullable: true })
  ngayHop: Date | null;

  @Column({ name: 'DiaDiem', type: 'varchar', length: 255, nullable: true })
  diaDiem: string | null;

  @Column({
    name: 'TrangThai',
    type: 'varchar',
    length: 30,
    default: 'NHAP',
  })
  trangThai: TrangThaiHoiDong;

  @Column({ name: 'LyDoNgoaiLe', type: 'varchar', length: 500, nullable: true })
  lyDoNgoaiLe: string | null;

  @Column({
    name: 'DiemTrungBinh',
    type: 'decimal',
    precision: 4,
    scale: 2,
    nullable: true,
    transformer: {
      to: (val?: number | null) => (val === undefined ? null : val),
      from: (val?: string | null) =>
        val === null || val === undefined ? null : Number(val),
    },
  })
  diemTrungBinh: number | null;

  @Column({ name: 'KetLuan', type: 'varchar', length: 30, nullable: true })
  ketLuan: KetLuanNghiemThu | null;

  @Column({ name: 'SoLanChinhSua', type: 'int', default: 0 })
  soLanChinhSua: number;

  @Column({ name: 'NgayChot', type: 'datetime', nullable: true })
  ngayChot: Date | null;

  @Column({ name: 'NgayChotDiem', type: 'datetime', nullable: true })
  ngayChotDiem: Date | null;

  @OneToMany('ThanhVienHoiDong', 'hoiDong', { cascade: true })
  thanhViens: Relation<ThanhVienHoiDong[]>;

  @OneToMany('DiemNghiemThu', 'hoiDong')
  diems: Relation<DiemNghiemThu[]>;
}
