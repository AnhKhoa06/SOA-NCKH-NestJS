import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('DangKyBanSao')
export class DangKyBanSao {
  @PrimaryColumn({ name: 'MaDangKy', type: 'int' })
  maDangKy: number;

  @Column({ name: 'MaDeTai', type: 'int' })
  maDeTai: number;

  @Column({ name: 'TrangThai', type: 'varchar', length: 30 })
  trangThai: string;

  @Column({ name: 'Version', type: 'int' })
  version: number;

  @Column({ name: 'OccurredAt', type: 'datetime', precision: 3 })
  occurredAt: Date;
}
