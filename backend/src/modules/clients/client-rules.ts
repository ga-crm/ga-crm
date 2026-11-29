import { normalizeName } from '../../common/normalize.js';
import type { PolicyProduct } from './infrastructure/client.entities.js';

/** MAN-2: `dd/mm` from `YYYY-MM-DD`. */
export const birthDayMonthOf = (dob: string): string =>
  `${dob.slice(8, 10)}/${dob.slice(5, 7)}`;

/** TENANT-5: what a hand-entered line takes from the product it names. */
export interface ProductRef {
  productCode: string;
  productName: string;
  productRole: string;
  /** PRG: the programme an older line came from, kept when that line is sent back unchanged. */
  programCode?: string;
}

export interface ProductLineInput {
  insuredName?: string;
  insuredDob?: string;
  insuredGender?: string;
  productCode: string;
  sumAssuredVnd?: number;
  termYears?: number;
  status?: string;
  annualPremiumVnd?: number;
  productRole?: string;
  startDate?: string;
}

/**
 * POL-3 and PRD-1 to PRD-4: the product lines of a policy entered by hand. Returns the lines, or the
 * index of the first line that repeats a product for the same insured person.
 */
export function buildProductLines(input: {
  lines: readonly ProductLineInput[];
  products: ReadonlyMap<string, ProductRef>;
  mainInsured: { clientId?: string; name: string };
}): { products: PolicyProduct[] } | { repeated: number } {
  const seen = new Set<string>();
  const products: PolicyProduct[] = [];
  for (const [index, line] of input.lines.entries()) {
    const product = input.products.get(line.productCode)!;
    const name = line.insuredName?.trim() || input.mainInsured.name;
    // PRD-3: only the main insured is a client; a name alone never becomes a client link
    const isMain =
      normalizeName(name) === normalizeName(input.mainInsured.name);
    // PRD-4: one product once per insured person
    const person = isMain
      ? `#${input.mainInsured.clientId ?? ''}`
      : normalizeName(name);
    const key = `${product.productCode}|${person}`;
    if (seen.has(key)) return { repeated: index };
    seen.add(key);
    products.push({
      // TENANT-5: the DLVN code, so a later 04 import matches this line (PRD-6)
      productCode: product.productCode,
      ...(isMain &&
        input.mainInsured.clientId && {
          insuredClientId: input.mainInsured.clientId,
        }),
      productName: product.productName,
      // The product's role unless the line says otherwise
      productRole: line.productRole ?? product.productRole,
      ...(product.programCode && { programCode: product.programCode }),
      insuredName: name,
      ...(line.insuredDob && { insuredDob: line.insuredDob }),
      ...(line.insuredGender && { insuredGender: line.insuredGender }),
      ...(line.sumAssuredVnd !== undefined && {
        sumAssuredVnd: line.sumAssuredVnd,
      }),
      ...(line.termYears !== undefined && { termYears: line.termYears }),
      ...(line.status && { status: line.status }),
      ...(line.annualPremiumVnd !== undefined && {
        annualPremiumVnd: line.annualPremiumVnd,
      }),
      ...(line.startDate && { startDate: line.startDate }),
    });
  }
  return { products };
}

/** POL-7 (open question 12b, decided 14/11/2026): how long a policy entered by hand can be deleted. */
export const POLICY_DELETE_DAYS = 7;

/**
 * Decided 29/11/2026 (list 30/11/2026): every basic fact of the client is filled, which puts a
 * "verified" check by their name: phone, birthday (date or day and month), gender, marital status,
 * tier and at least one looking-after agent.
 */
export function hasBasicFacts(client: {
  phone: string | null;
  dob: string | null;
  birthDayMonth: string | null;
  gender: string | null;
  maritalStatus: string | null;
  tier: string | null;
  ownerAgentCodes: string[];
}): boolean {
  return (
    !!client.phone &&
    !!(client.dob || client.birthDayMonth) &&
    !!client.gender &&
    !!client.maritalStatus &&
    !!client.tier &&
    client.ownerAgentCodes.length > 0
  );
}

/**
 * Decided 29/11/2026: the "Nhập tay" label. A client or policy entered by hand stops being labelled
 * so once a Success file has written it, since DLVN's record now backs it.
 */
export function enteredByHand(record: {
  origin: string;
  lastImportId: string | null;
}): boolean {
  return record.origin === 'MANUAL' && !record.lastImportId;
}

/**
 * POL-7: a policy entered by hand by mistake may be deleted while it is still only the GA's: entered
 * by hand, never written by a Success import (which would make it DLVN's record), and at most 7
 * days old.
 */
export function policyDeletable(
  policy: { origin: string; lastImportId: string | null; createdAt: Date },
  now: Date,
): boolean {
  return (
    policy.origin === 'MANUAL' &&
    !policy.lastImportId &&
    now.getTime() - policy.createdAt.getTime() <= POLICY_DELETE_DAYS * 86_400_000
  );
}
