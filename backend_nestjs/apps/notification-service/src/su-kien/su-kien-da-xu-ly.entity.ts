import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'SuKienDaXuLy' })
export class SuKienDaXuLy {
  @PrimaryColumn({ name: 'EventId', type: 'varchar', length: 36 })
  eventId!: string;

  @CreateDateColumn({ name: 'NgayXuLy', type: 'datetime' })
  ngayXuLy!: Date;
}
