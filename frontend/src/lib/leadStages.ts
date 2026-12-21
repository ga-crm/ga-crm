import type { LeadStage } from './types'

/** LEAD-19: what a manual move asks for. */
export const APPLICATION_NO = /^[A-Za-z0-9]{4,20}$/
export const POLICY_NO = /^\d{9}$/

/** LEAD-19: NEW is never a target; ISSUED (to or from) is for lead managers only. */
export function canMove(from: LeadStage, to: LeadStage, manages: boolean): boolean {
  if (from === to || to === 'NEW') return false
  if ((to === 'ISSUED' || from === 'ISSUED') && !manages) return false
  return true
}

/** LEAD-17, OPT-7: the care results that move a lead, as `LEAD_CARE_STATUSES` in the API; a value the GA added is only a label. */
const SYSTEM_CARE: readonly string[] = ['NOT_INTERESTED', 'LOW_POTENTIAL', 'HIGH_POTENTIAL', 'WON', 'DROPPED', 'CARING']

/**
 * Decided 21/12/2026 (owner): the stage a new interest or care result gives the lead, shown in
 * "Cập nhật lead" before it is saved. The same steps as the API's `stageFor`, `stageAfter` and
 * `loggedStage`: "Đã chốt" means "Đã nộp HSYCBH", "Không quan tâm" and "Chốt xịt" mean "Thất bại", a new
 * or lost lead classified is "Đã liên hệ", but a new lead stays at "Mới" until a contact is logged.
 */
export function stageAfterChoice(
  lead: { stage: LeadStage; interest?: string | null; careStatus?: string | null; lastContactAt?: string | null },
  next: { interest: string; careStatus: string },
): LeadStage {
  const interest = next.interest || null
  const care = next.careStatus || null
  const system = care && SYSTEM_CARE.includes(care) ? care : null
  const drives = interest !== (lead.interest ?? null) || (care !== (lead.careStatus ?? null) && !!system)
  if (!drives) return lead.stage
  let stage = lead.stage
  if (system === 'WON') stage = lead.stage === 'ISSUED' ? 'ISSUED' : 'SUBMITTED'
  else if (system === 'DROPPED' || system === 'NOT_INTERESTED') stage = 'LOST'
  else if ((lead.stage === 'NEW' || lead.stage === 'LOST') && (system || interest)) stage = 'CONTACTED'
  return lead.stage === 'NEW' && stage === 'CONTACTED' && !lead.lastContactAt ? 'NEW' : stage
}
