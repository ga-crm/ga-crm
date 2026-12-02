/**
 * TASK-1: a row of `tasks`, as leads reads and writes it. The table and its entity belong to the
 * work module (docs/kien-truc-backend.md, section 11), which leads may not import.
 */
export interface LeadTask {
  id: string;
  tenantId: string;
  leadId: string | null;
  clientId: string | null;
  signal: string | null;
  agentCode: string | null;
  title: string;
  dueAt: Date;
  status: 'OPEN' | 'DONE' | 'CANCELLED';
  source: 'APP' | 'AUTO_ASSIGN' | 'NEXT_ACTION' | 'SIGNAL';
  doneAt: Date | null;
  doneBy: string | null;
  suspendedByDelete: boolean | null;
  createdBy: string;
  createdAt: Date;
}
