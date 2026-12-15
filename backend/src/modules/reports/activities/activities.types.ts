/** A CRM contact behind a number of R2 (decided 26/11/2026). */
export interface CrmDetail {
  id: string;
  agentCode: string;
  type: string;
  occurredAt: Date;
  phone: string | null;
  note: string | null;
  leadId: string | null;
  leadName: string | null;
  clientId: string | null;
  clientName: string | null;
}

/** A 07_Activities row behind a number of R2. */
export interface SuccessDetail {
  activityId: string;
  agentCode: string;
  activityType: string;
  callType: string | null;
  activityDate: string;
  startedAt: Date;
  status: string;
  phoneKey: string | null;
  title: string | null;
  note: string | null;
  location: string | null;
  customerName: string | null;
}

/** A comment behind the "Góp ý" number of R2 (decided 15/12/2026). */
export interface CommentDetail {
  id: string;
  agentCode: string;
  createdAt: Date;
  body: string;
  leadId: string | null;
  leadName: string | null;
  clientId: string | null;
  clientName: string | null;
}

/** A note behind the "Tiến độ tư vấn" number of R2 (decided 16/12/2026). */
export interface NoteDetail {
  id: string;
  agentCode: string;
  occurredAt: Date;
  note: string;
  leadId: string | null;
  leadName: string | null;
  clientId: string | null;
  clientName: string | null;
}

