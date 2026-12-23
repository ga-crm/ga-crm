import type { SelectQueryBuilder } from 'typeorm';
import { normalizeName } from '../../../common/normalize.js';
import { escapeLike } from '../../../common/pagination.js';
import type { Actor } from '../../../common/rbac.js';
import { seesEveryContact } from '../../access/access.api.js';
import type { Lead } from './lead.entities.js';

/** LEAD-35: the leads whose name holds this text, or whose phone does when the person sees it. */
export function searchLeads(
  builder: SelectQueryBuilder<Lead>,
  actor: Actor,
  q: string,
  line?: readonly string[],
): SelectQueryBuilder<Lead> {
  const name = `%${escapeLike(normalizeName(q))}%`;
  const digits = q.replace(/\D/g, '');
  // PDP-3: searching by phone would let others confirm a number they only see masked, so a
  // number finds only the leads whose phone the person sees: their own (03/12/2026), any lead
  // for the GA director (09/12/2026), their line's for a line manager (15/12/2026)
  if (digits.length >= 3 && seesEveryContact(actor))
    builder.andWhere('(lead.nameNorm LIKE :name OR lead.phone LIKE :digits)', {
      name,
      digits: `%${digits}%`,
    });
  else if (digits.length >= 3 && actor.agentCode)
    builder.andWhere(
      '(lead.nameNorm LIKE :name OR (lead.phone LIKE :digits AND lead.assignedAgentCode IN (:...ownCodes)))',
      {
        name,
        digits: `%${digits}%`,
        ownCodes: line?.length ? line : [actor.agentCode],
      },
    );
  else builder.andWhere('lead.nameNorm LIKE :name', { name });
  return builder;
}
