import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import type { KinhPhiDeTai } from './kinh-phi-de-tai.entity';

@Entity('MucChiKinhPhi')
export class MucChiKinhPhi {
  @PrimaryGeneratedColumn({ name: 'MaMucChi' })
  maMucChi: number;

  @Column({ name: 'MaKinhPhi', type: 'int' })
  maKinhPhi: number;

  @Column({
    name: 'NhomChi',
    type: 'varchar',
    length: 30,
    default: 'NGAY_CONG',
  })
  nhomChi: string;

  @Column({ name: 'NoiDung', type: 'varchar', length: 255 })
  noiDung: string;

  @Column({ name: 'NguoiThucHien', type: 'varchar', length: 120, nullable: true })
  nguoiThucHien: string | null;

  @Column({
    name: 'SoLuong',
    type: 'decimal',
    precision: 8,
    scale: 2,
    default: 1,
    transformer: {
      to: (v: number) => v,
      from: (v: string | number | null) => (v === null ? 0 : Number(v)),
    },
  })
  soLuong: number;

  @Column({ name: 'DonViTinh', type: 'varchar', length: 30, default: 'Ngày công' })
  donViTinh: string;

  @Column({ name: 'DonGia', type: 'int', default: 150000 })
  donGia: number;

  @Column({ name: 'ThanhTien', type: 'int', default: 0 })
  thanhTien: number;

  @Column({ name: 'GhiChu', type: 'varchar', length: 255, nullable: true })
  ghiChu: string | null;

  @CreateDateColumn({ name: 'NgayTao' })
  ngayTao: Date;

  @ManyToOne('KinhPhiDeTai', 'mucChis', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'MaKinhPhi' })
  kinhPhi?: Relation<KinhPhiDeTai>;
}
