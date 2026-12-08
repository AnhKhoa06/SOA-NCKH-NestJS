import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

export type OutboxStatus = 'PENDING' | 'SENT' | 'FAILED';

@Entity('OutboxEvent')
export class OutboxEvent {
  @PrimaryColumn({ name: 'Id', type: 'varchar', length: 36 })
  id: string;

  @Column({ name: 'EventType', type: 'varchar', length: 100 })
  eventType: string;

  @Column({ name: 'RoutingKey', type: 'varchar', length: 100 })
  routingKey: string;

  @Column({ name: 'Payload', type: 'text' })
  payload: string;

  @Column({ name: 'Status', type: 'varchar', length: 20, default: 'PENDING' })
  status: OutboxStatus;

  @Column({ name: 'Attempts', type: 'int', default: 0 })
  attempts: number;

  @Column({ name: 'LastError', type: 'text', nullable: true })
  lastError: string | null;

  @CreateDateColumn({ name: 'CreatedAt' })
  createdAt: Date;

  @Column({ name: 'SentAt', type: 'datetime', nullable: true })
  sentAt: Date | null;
}
