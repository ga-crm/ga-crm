import type { AiContext } from './aiStream'

/** One quick question: its catalogue key (`assistant.quick.<key>`) and its task, so the router is skipped (AI-10). */
export interface QuickPrompt {
  key:
    | 'myDay'
    | 'overdueLeads'
    | 'careWeek'
    | 'lineOverdue'
    | 'coach'
    | 'gaWeek'
    | 'unopened'
    | 'howImport'
    | 'howInvite'
    | 'leadSummary'
    | 'leadNext'
    | 'leadMessage'
    | 'clientSummary'
    | 'clientGaps'
    | 'clientWishes'
    | 'leadPriority'
    | 'premiumDue'
    | 'closeChance'
    | 'careMore'
    | 'careOpportunity'
    | 'upsell'
    | 'lineCloseChance'
    | 'lineSupport'
    | 'gaCloseChance'
    | 'leadChance'
    | 'clientCarePlan'
  task: 'LOOKUP' | 'KNOWLEDGE' | 'ANALYSIS' | 'PLANNING' | 'CREATIVE'
}

type Group = 'director' | 'manager' | 'agent' | 'admin'

const q = (key: QuickPrompt['key'], task: QuickPrompt['task']): QuickPrompt => ({ key, task })

/**
 * Decided 30/11/2026: the default quick questions by screen and role, until the GA writes its own (AI-1,
 * at most 8). Since 01/12/2026 (owner) they lead with sales questions: which leads are most likely to
 * close, which clients need more care, where there is room to care for or advise a client further.
 * A line manager's client questions are about their own book: they do not see their line's clients.
 */
const GENERAL: Record<Group, QuickPrompt[]> = {
  agent: [q('myDay', 'PLANNING'), q('closeChance', 'ANALYSIS'), q('careMore', 'ANALYSIS'), q('careOpportunity', 'ANALYSIS'), q('overdueLeads', 'LOOKUP'), q('careWeek', 'LOOKUP')],
  manager: [q('lineOverdue', 'LOOKUP'), q('lineCloseChance', 'ANALYSIS'), q('lineSupport', 'ANALYSIS'), q('coach', 'PLANNING'), q('careMore', 'ANALYSIS'), q('myDay', 'PLANNING')],
  director: [q('gaWeek', 'ANALYSIS'), q('gaCloseChance', 'ANALYSIS'), q('careMore', 'ANALYSIS'), q('careOpportunity', 'ANALYSIS'), q('unopened', 'LOOKUP'), q('myDay', 'PLANNING')],
  admin: [q('howImport', 'KNOWLEDGE'), q('howInvite', 'KNOWLEDGE')],
}

const BY_SCREEN: Record<Exclude<AiContext, 'GENERAL'>, QuickPrompt[]> = {
  LEAD: [q('leadSummary', 'LOOKUP'), q('leadChance', 'ANALYSIS'), q('leadNext', 'PLANNING'), q('leadMessage', 'CREATIVE')],
  CLIENT: [q('clientSummary', 'LOOKUP'), q('clientGaps', 'ANALYSIS'), q('clientCarePlan', 'PLANNING'), q('clientWishes', 'CREATIVE')],
  LEAD_LIST: [q('leadPriority', 'ANALYSIS'), q('closeChance', 'ANALYSIS'), q('overdueLeads', 'LOOKUP')],
  CLIENT_LIST: [q('careMore', 'ANALYSIS'), q('careOpportunity', 'ANALYSIS'), q('upsell', 'ANALYSIS'), q('careWeek', 'LOOKUP'), q('premiumDue', 'LOOKUP')],
}

function groupOf(roles: readonly string[]): Group {
  // Decided 04/12/2026: Admin runs the GA with the director
  if (roles.includes('GAD') || roles.includes('ADMIN')) return 'director'
  if (roles.includes('BM') || roles.includes('UM')) return 'manager'
  if (roles.includes('FC')) return 'agent'
  return 'admin'
}

/** AI-1, AI-8: the quick questions shown before the first question of a conversation. */
export function quickPrompts(context: AiContext, roles: readonly string[]): QuickPrompt[] {
  return context === 'GENERAL' ? GENERAL[groupOf(roles)] : BY_SCREEN[context]
}
