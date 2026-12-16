/**
 * Decided 29/11/2026: LEAVE_SUPPORT, the sender asks to stop supporting the one lead named; SUPPORT,
 * whoever works the lead asks for someone to support it.
 */
export type AssignmentKind = 'LEAD' | 'CLIENT' | 'LEAVE_SUPPORT' | 'SUPPORT';

export type AssignmentStatus =
  'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

/** One row of `assignment_requests`. */
export interface RequestRow {
  id: string;
  kind: AssignmentKind;
  recordIds: string[];
  toAgentCode: string | null;
  requestedBy: string;
  createdAt: Date;
  status: AssignmentStatus;
  decidedBy: string | null;
  decidedAt: Date | null;
  note: string | null;
  reason: string | null;
}

/** A lead or client a request names, with the agent who has it now. */
export interface NamedRecord {
  id: string;
  name: string;
  agentCode: string | null;
  /** Decided 16/12/2026: a lead deleted, merged or erased; clients leave it out. */
  deleted?: boolean;
}
