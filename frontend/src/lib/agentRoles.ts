import { t } from '../i18n'
import type { MessageKey } from '../i18n'

/**
 * Decided 15/12/2026 (owner): what each level of the agent tree does. Decided 16/12/2026 (owner):
 * SUM is the GA director at the head of the tree, AD (decided 17/12/2026) the Admin's own level
 * under them, BM runs a "Ban kinh doanh", UM a "Phòng kinh doanh", and FC and SA, one level, advise
 * customers. A Success rank, not
 * the person's role in the app (ROLE-6).
 */
export const RANK_ORDER = ['SUM', 'AD', 'BM', 'UM', 'SA', 'FC'] as const

export const rankRole = (rank: string): string =>
  (RANK_ORDER as readonly string[]).includes(rank) ? t(`agents.rankRole.${rank}` as MessageKey) : rank

/**
 * Decided 15/12/2026 (owner): the agent who heads the tree is the GA director, named with the GA:
 * "Giám đốc GA Thử nghiệm" for a GA called "GA Thử nghiệm" (the GA is not said twice).
 */
export const directorTitle = (gaName: string | null | undefined): string => {
  const name = (gaName ?? '').trim()
  if (!name) return t('agents.director')
  return /^GA\s/i.test(name) ? t('agents.directorOfNamed', { name }) : t('agents.directorOf', { name })
}
