import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('DeTai')
export class DeTai {
  @PrimaryGeneratedColumn({ name: 'MaDeTai' })
  maDeTai: number;

  @Column({ name: 'TenDeTai' })
  tenDeTai: string;

  @Column({ name: 'MoTa', type: 'text', nullable: true })
  moTa: string | null;

  @Column({ name: 'GiangVienHuongDan', nullable: true })
  giangVienHuongDan: string;

  @Column({ name: 'MaGV', type: 'varchar', length: 20, nullable: true })
  maGV: string | null;

  @Column({ name: 'MaNganh', type: 'varchar', length: 20, nullable: true })
  maNganh: string | null;

  @Column({
    name: 'GpaYeuCau',
    type: 'decimal',
    precision: 3,
    scale: 2,
    default: 0,
    transformer: {
      to: (v: number) => v,
      from: (v: string | number | null) => (v === null ? 0 : Number(v)),
    },
  })
  gpaYeuCau: number;

  @Column({ name: 'ChiTieu', default: 1 })
  chiTieu: number;

  @Column({ name: 'TrangThai', type: 'varchar', length: 30, default: 'CHO_DUYET' })
  trangThai: string;

  @Column({ name: 'LyDoTuChoi', type: 'varchar', length: 500, nullable: true })
  lyDoTuChoi: string | null;

  @Column({ name: 'MaDot', type: 'int', nullable: true })
  maDot: number | null;

  @Column({ name: 'TuKhoa', type: 'varchar', length: 500, nullable: true })
  tuKhoa: string | null;

  @Column({ name: 'SoDaDuyet', default: 0 })
  soDaDuyet: number;

  @Column({ name: 'NgayBatDauThucHien', type: 'datetime', nullable: true })
  ngayBatDauThucHien: Date | null;

  @Column({ name: 'HanBaoCaoTienDo', type: 'datetime', nullable: true })
  hanBaoCaoTienDo: Date | null;

  @Column({ name: 'HanKetThuc', type: 'datetime', nullable: true })
  hanKetThuc: Date | null;

  @Column({ name: 'MucTrung', type: 'varchar', length: 30, default: 'CHUA_KIEM_TRA' })
  mucTrung: string;

  @Column({
    name: 'DiemTuongDongMax',
    type: 'decimal',
    precision: 4,
    scale: 3,
    nullable: true,
    transformer: {
      to: (v: number | null) => v,
      from: (v: string | number | null) => (v === null ? null : Number(v)),
    },
  })
  diemTuongDongMax: number | null;

  @Column({ name: 'AiEventVersion', type: 'int', nullable: true, select: false })
  aiEventVersion: number | null;

  @Column({ name: 'AiEventOccurredAt', type: 'datetime', precision: 3, nullable: true, select: false })
  aiEventOccurredAt: Date | null;

  @Column({ name: 'DaXoa', type: 'tinyint', default: 0 })
  daXoa: boolean;

  @CreateDateColumn({ name: 'NgayTao' })
  ngayTao: Date;

  @UpdateDateColumn({ name: 'NgayCapNhat' })
  ngayCapNhat: Date;
}
