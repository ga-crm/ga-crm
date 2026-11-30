import type { AiContext } from './aiStream'

/** One quick question: its catalogue key (`assistant.quick.<key>`) and its task, so the router is skipped (AI-10). */
export interface QuickPrompt {
  key: 'myDay' | 'overdueLeads' | 'careWeek' | 'lineOverdue' | 'coach' | 'gaWeek' | 'unopened' | 'howImport' | 'howInvite' | 'leadSummary' | 'leadNext' | 'leadMessage' | 'clientSummary' | 'clientGaps' | 'clientWishes' | 'leadPriority' | 'premiumDue'
  task: 'LOOKUP' | 'KNOWLEDGE' | 'ANALYSIS' | 'PLANNING' | 'CREATIVE'
}

type Group = 'director' | 'manager' | 'agent' | 'admin'

const q = (key: QuickPrompt['key'], task: QuickPrompt['task']): QuickPrompt => ({ key, task })

/** Decided 30/11/2026: the default quick questions by screen and role, until the GA writes its own (AI-1). */
const GENERAL: Record<Group, QuickPrompt[]> = {
  agent: [q('myDay', 'PLANNING'), q('overdueLeads', 'LOOKUP'), q('careWeek', 'LOOKUP')],
  manager: [q('lineOverdue', 'LOOKUP'), q('coach', 'PLANNING'), q('myDay', 'PLANNING')],
  director: [q('gaWeek', 'ANALYSIS'), q('unopened', 'LOOKUP'), q('myDay', 'PLANNING')],
  admin: [q('howImport', 'KNOWLEDGE'), q('howInvite', 'KNOWLEDGE')],
}

const BY_SCREEN: Record<Exclude<AiContext, 'GENERAL'>, QuickPrompt[]> = {
  LEAD: [q('leadSummary', 'LOOKUP'), q('leadNext', 'PLANNING'), q('leadMessage', 'CREATIVE')],
  CLIENT: [q('clientSummary', 'LOOKUP'), q('clientGaps', 'ANALYSIS'), q('clientWishes', 'CREATIVE')],
  LEAD_LIST: [q('leadPriority', 'ANALYSIS'), q('overdueLeads', 'LOOKUP')],
  CLIENT_LIST: [q('careWeek', 'LOOKUP'), q('premiumDue', 'LOOKUP')],
}

function groupOf(roles: readonly string[]): Group {
  if (roles.includes('GAD')) return 'director'
  if (roles.includes('BM') || roles.includes('UM')) return 'manager'
  if (roles.includes('FC')) return 'agent'
  return 'admin'
}

/** AI-1, AI-8: the quick questions shown before the first question of a conversation. */
export function quickPrompts(context: AiContext, roles: readonly string[]): QuickPrompt[] {
  return context === 'GENERAL' ? GENERAL[groupOf(roles)] : BY_SCREEN[context]
}
