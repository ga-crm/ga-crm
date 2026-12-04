import { Column, Entity, PrimaryColumn } from 'typeorm';

const id = () => PrimaryColumn({ type: 'uuid', default: () => 'uuidv7()' });
const text = () => Column({ type: 'text', nullable: true });
const time = () => Column({ type: 'timestamptz', nullable: true });
const ref = () => Column({ type: 'uuid', nullable: true });

export const TASK_STATUSES = ['OPEN', 'DONE', 'CANCELLED'] as const;
/** TASK-1; SIGNAL is a task made from a care opportunity (SIG-2). */
export const TASK_SOURCES = [
  'APP',
  'AUTO_ASSIGN',
  'NEXT_ACTION',
  'SIGNAL',
] as const;

/** TASK-1 */
@Entity('tasks')
export class Task {
  @id() id: string;
  @Column({ type: 'uuid' }) tenantId: string;
  @ref() leadId: string | null;
  @Column({ type: 'uuid', nullable: true }) clientId: string | null;
  @text() signal: string | null;
  @text() agentCode: string | null;
  @Column({ type: 'text' }) title: string;
  @Column({ type: 'timestamptz' }) dueAt: Date;
  @Column({ type: 'text' }) status: (typeof TASK_STATUSES)[number];
  @Column({ type: 'text' }) source: (typeof TASK_SOURCES)[number];
  @time() doneAt: Date | null;
  @ref() doneBy: string | null;
  @Column({ type: 'boolean', nullable: true }) suspendedByDelete:
    boolean | null;
  @Column({ type: 'uuid' }) createdBy: string;
  @Column({ type: 'timestamptz' }) createdAt: Date;
}
