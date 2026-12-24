import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';
import type { MucChiKinhPhi } from './muc-chi-kinh-phi.entity';

@Entity('KinhPhiDeTai')
export class KinhPhiDeTai {
  @PrimaryGeneratedColumn({ name: 'MaKinhPhi' })
  maKinhPhi: number;

  @Column({ name: 'MaDeTai', type: 'int', unique: true })
  maDeTai: number;

  @Column({ name: 'DinhMucToiDa', type: 'int', default: 4000000 })
  dinhMucToiDa: number;

  @Column({ name: 'TongDuToan', type: 'int', default: 0 })
  tongDuToan: number;

  @Column({ name: 'SoTienDaCap', type: 'int', default: 0 })
  soTienDaCap: number;

  @Column({ name: 'MaSVDaiDien', type: 'varchar', length: 20, nullable: true })
  maSVDaiDien: string | null;

  @Column({ name: 'TenSVDaiDien', type: 'varchar', length: 255, nullable: true })
  tenSVDaiDien: string | null;

  @Column({
    name: 'TrangThai',
    type: 'varchar',
    length: 30,
    default: 'CHUA_DUYET',
  })
  trangThai: string;

  @Column({ name: 'GhiChu', type: 'varchar', length: 500, nullable: true })
  ghiChu: string | null;

  @Column({ name: 'NguoiDuyet', type: 'varchar', length: 50, nullable: true })
  nguoiDuyet: string | null;

  @Column({ name: 'NgayDuyet', type: 'datetime', nullable: true })
  ngayDuyet: Date | null;

  @Column({ name: 'NgayTamUng', type: 'datetime', nullable: true })
  ngayTamUng: Date | null;

  @Column({ name: 'NgayQuyetToan', type: 'datetime', nullable: true })
  ngayQuyetToan: Date | null;

  @CreateDateColumn({ name: 'NgayTao' })
  ngayTao: Date;

  @UpdateDateColumn({ name: 'NgayCapNhat' })
  ngayCapNhat: Date;

  @OneToMany('MucChiKinhPhi', 'kinhPhi')
  mucChis?: Relation<MucChiKinhPhi>[];
}
