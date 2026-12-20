import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import type { HoiDong } from './hoi-dong.entity';

@Entity('DiemNghiemThu')
export class DiemNghiemThu {
  @PrimaryGeneratedColumn({ name: 'MaDiem' })
  maDiem: number;

  @Column({ name: 'MaHoiDong' })
  maHoiDong: number;

  @Column({ name: 'MaGV', type: 'varchar', length: 20 })
  maGV: string;

  @Column({ name: 'TieuChi', type: 'varchar', length: 50 })
  tieuChi: string;

  @Column({
    name: 'Diem',
    type: 'decimal',
    precision: 4,
    scale: 2,
    transformer: {
      to: (val: number) => val,
      from: (val: string | number) => Number(val),
    },
  })
  diem: number;

  @Column({ name: 'NhanXet', type: 'varchar', length: 500, nullable: true })
  nhanXet: string | null;

  @UpdateDateColumn({ name: 'NgayCapNhat', type: 'datetime' })
  ngayCapNhat: Date;

  @ManyToOne('HoiDong', 'diems', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'MaHoiDong' })
  hoiDong: Relation<HoiDong>;
}
