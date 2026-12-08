import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'LichNhac' })
export class LichNhac {
  @PrimaryGeneratedColumn({ name: 'IdLichNhac' })
  idLichNhac!: number;

  @Column({ name: 'MaNguoiNhan', type: 'varchar', length: 20 })
  maNguoiNhan!: string;

  @Column({ name: 'Loai', type: 'varchar', length: 50 })
  loai!: string;

  @Column({ name: 'MaDoiTuong', type: 'varchar', length: 50 })
  maDoiTuong!: string;

  @Column({ name: 'ThoiDiemGui', type: 'datetime' })
  thoiDiemGui!: Date;

  @Column({ name: 'MocNgay', type: 'int' })
  mocNgay!: number;

  @Column({ name: 'DaGui', type: 'boolean', default: false })
  daGui!: boolean;

  @Column({ name: 'DaHuy', type: 'boolean', default: false })
  daHuy!: boolean;
}
