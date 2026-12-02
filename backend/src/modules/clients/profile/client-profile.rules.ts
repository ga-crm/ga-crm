import { normalizeName } from '../../../common/normalize.js';
import type {
  Policy,
  PolicyClient,
  PolicyProduct,
} from '../shared/client.entities.js';
import type { Fields } from '../shared/client.rules.js';
import type { PolicyRole } from '../shared/client.constants.js';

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
