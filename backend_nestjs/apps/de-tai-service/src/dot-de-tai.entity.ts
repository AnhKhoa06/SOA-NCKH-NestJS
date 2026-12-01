import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('DotDeTai')
export class DotDeTai {
  @PrimaryGeneratedColumn({ name: 'MaDot' })
  maDot: number;

  @Column({ name: 'TenDot', type: 'varchar', length: 100 })
  tenDot: string;

  @Column({ name: 'NamHoc', type: 'varchar', length: 20 })
  namHoc: string;

  @Column({ name: 'NgayMoDangKy', type: 'datetime' })
  ngayMoDangKy: Date;

  @Column({ name: 'NgayDongDangKy', type: 'datetime' })
  ngayDongDangKy: Date;

  @Column({ name: 'HanTienDo', type: 'datetime' })
  hanTienDo: Date;

  @Column({ name: 'HanTongKet', type: 'datetime' })
  hanTongKet: Date;

  @Column({ name: 'NgayNghiemThu', type: 'datetime' })
  ngayNghiemThu: Date;

  @Column({ name: 'TrangThai', type: 'varchar', length: 30, default: 'SAP_MO' })
  trangThai: string;

  @CreateDateColumn({ name: 'NgayTao' })
  ngayTao: Date;

  @UpdateDateColumn({ name: 'NgayCapNhat' })
  ngayCapNhat: Date;
}
