import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity('ProcessedEvent')
export class ProcessedEvent {
  @PrimaryColumn({ name: 'EventId', type: 'varchar', length: 36 })
  eventId: string;

  @Column({ name: 'EventType', type: 'varchar', length: 100 })
  eventType: string;

  @CreateDateColumn({ name: 'ProcessedAt' })
  processedAt: Date;
}
