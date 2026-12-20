import type { Lead } from '../shared/lead.entities.js';

/**
 * What a lead given out changes to (`restart`), or null when nothing. Decided 20/12/2026 (owner): a
 * lead moved to another agent (`fresh`), or given again after "Chốt xịt", starts with no care result
 * and an undetermined interest; the new agent picks the level of care. A won lead keeps its result.
 */
export function restartOf(
  lead: Pick<Lead, 'careStatus' | 'interest' | 'stage'>,
  fresh: boolean,
): Partial<Pick<Lead, 'careStatus' | 'interest' | 'stage'>> | null {
  if (lead.careStatus === 'WON') return null;
  const care = fresh || lead.careStatus === 'DROPPED' ? null : lead.careStatus;
  const plan: Partial<Pick<Lead, 'careStatus' | 'interest' | 'stage'>> = {};
  if (care !== lead.careStatus) plan.careStatus = care;
  if (fresh && lead.interest !== 'UNDETERMINED') plan.interest = 'UNDETERMINED';
  if ('careStatus' in plan && lead.stage === 'LOST') plan.stage = 'CONTACTED';
  return Object.keys(plan).length > 0 ? plan : null;
}
