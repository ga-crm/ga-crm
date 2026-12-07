import type { Policy, PolicyProduct } from './client.entities.js';
import { isActiveStatus } from './client-links.rules.js';

/** Decided 07/12/2026: what the insurer's product file says of a line, and whether it is in force. */
export const fileLine = (
  policy: Pick<Policy, 'status'>,
  line: PolicyProduct,
) => ({
  lineNo: line.lineNo ?? null,
  productType: line.productType ?? null,
  premiumVnd: line.premiumVnd ?? null,
  sumAssuredNote: line.sumAssuredNote ?? null,
  // COV-1: the product and its policy must both be in force; a line with no status follows its policy
  active:
    isActiveStatus(policy.status) &&
    (!line.status || isActiveStatus(line.status)),
});
