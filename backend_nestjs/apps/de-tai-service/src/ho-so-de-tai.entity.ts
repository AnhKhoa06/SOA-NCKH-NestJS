import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('HoSoDeTai')
export class HoSoDeTai {
  @PrimaryGeneratedColumn({ name: 'MaHoSo' })
  maHoSo: number;

  @Column({ name: 'MaDeTai' })
  maDeTai: number;

  @Column({ name: 'Loai', type: 'varchar', length: 30 })
  loai: string;

  @Column({ name: 'PhienBan' })
  phienBan: number;

  @Column({ name: 'DuongDan', type: 'varchar', length: 500 })
  duongDan: string;

  @Column({ name: 'TenTep', type: 'varchar', length: 255 })
  tenTep: string;

  @Column({ name: 'KichThuoc' })
  kichThuoc: number;

  @Column({ name: 'NguoiNop', type: 'varchar', length: 20 })
  nguoiNop: string;

  @CreateDateColumn({ name: 'NgayNop' })
  ngayNop: Date;
}
