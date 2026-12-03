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
