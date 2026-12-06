import { normalizeName } from '../../../common/normalize.js';
import type {
  Policy,
  PolicyClient,
  PolicyProduct,
} from '../shared/client.entities.js';
import type { Fields } from '../shared/client.rules.js';
import type { PolicyRole } from '../shared/client.constants.js';
import { fieldText } from '../shared/client.rules.js';

/**
 * MAN-1 + CUS-11 + PRD-3, as decided on 25/11/2026: how a client added on a policy joins it: the
 * link for their role, the holder or main insured fields they take, and the product lines that
 * named them only by name.
 */
export function placeOnPolicy(input: {
  clientId: string;
  role: PolicyRole;
  name: string;
  nameNorm: string;
  policy: Pick<Policy, 'clients' | 'products'> | null;
}): { link: PolicyClient; fields: Fields; products: PolicyProduct[] } {
  const { clientId: id, role, name, nameNorm, policy } = input;
  const holder = role === 'PO';
  // CUS-11: one main insured; anyone else insured is on a product line (PRD-3)
  const mainInsured =
    role === 'LI' &&
    !(policy?.clients ?? []).some(
      (link) => link.role === 'LI' && link.source === 'POLICY' && !link.endedAt,
    );
  const link: PolicyClient = {
    clientId: id,
    role,
    source: role === 'LI' && !mainInsured ? 'PRODUCT' : 'POLICY',
  };
  const fields: Fields = {
    ...(holder && {
      holderClientId: id,
      holderName: name,
      holderNameNorm: nameNorm,
    }),
    ...(mainInsured && {
      insuredClientId: id,
      insuredName: name,
      insuredNameNorm: nameNorm,
    }),
  };
  // PRD-3: a product line that named this insured person only by name is now theirs
  const products = (policy?.products ?? []).map((line) =>
    role === 'LI' &&
    !line.insuredClientId &&
    line.insuredName &&
    normalizeName(line.insuredName) === nameNorm
      ? { ...line, insuredClientId: id }
      : line,
  );
  return { link, fields, products };
}

/** Decided 07/12/2026: the policy columns of the client file a client is entered with. */
export const POLICY_DETAIL_FIELDS = [
  'status',
  'effectiveDate',
  'maturityDate',
  'premiumFrequency',
  'plannedPremiumVnd',
  'basePremiumVnd',
  'unpaidPremiumVnd',
  'aplDebtVnd',
  'hasBeneficiary',
] as const;

/**
 * Decided 07/12/2026 (owner): the policy details typed with a client. A new policy takes every one
 * given; a stored policy only those it lacks, so adding a person never overwrites a policy. The main
 * insured's name: the client themself when it is their own name and they hold the policy, otherwise
 * a person known only by that name (PRD-3), and only while the policy has no main insured.
 */
export function policyDetails(input: {
  details:
    | Partial<
        Record<(typeof POLICY_DETAIL_FIELDS)[number] | 'insuredName', unknown>
      >
    | undefined;
  clientId: string;
  role: PolicyRole;
  name: string;
  nameNorm: string;
  policy: Policy | null;
  placed: Fields;
}): { fields: Fields; insuredLink: PolicyClient | null } {
  const { details, policy } = input;
  const fields: Fields = {};
  if (!details) return { fields, insuredLink: null };
  const stored = (policy ?? {}) as unknown as Fields;
  for (const field of POLICY_DETAIL_FIELDS)
    if (details[field] !== undefined && fieldText(stored[field]) === undefined)
      fields[field] = details[field];
  const insured =
    typeof details.insuredName === 'string' ? details.insuredName.trim() : '';
  const hasInsured = !!(input.placed.insuredName ?? policy?.insuredName);
  if (!insured || hasInsured) return { fields, insuredLink: null };
  if (input.role === 'PO' && normalizeName(insured) === input.nameNorm)
    return {
      fields: {
        ...fields,
        insuredClientId: input.clientId,
        insuredName: input.name,
        insuredNameNorm: input.nameNorm,
      },
      insuredLink: { clientId: input.clientId, role: 'LI', source: 'POLICY' },
    };
  return {
    fields: {
      ...fields,
      insuredName: insured,
      insuredNameNorm: normalizeName(insured),
    },
    insuredLink: null,
  };
}
