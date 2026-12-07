import { normalizeName } from '../../../common/normalize.js';
import { isActiveStatus } from '../shared/client-links.rules.js';

/** COV-2 */
export const COVERAGE_GROUPS = [
  'LIFE',
  'HEALTH',
  'CI',
  'ACCIDENT',
  'MATERNITY',
  'OTHER',
] as const;
export type CoverageGroup = (typeof COVERAGE_GROUPS)[number];
/** COV-4: the groups whose absence is a gap. */
export const GAP_GROUPS: readonly CoverageGroup[] = [
  'HEALTH',
  'CI',
  'ACCIDENT',
];

/** COV-3: keywords, in the order they are tried. */
const GROUP_WORDS: [CoverageGroup, readonly string[]][] = [
  ['MATERNITY', ['THAI SAN', 'MATERNITY']],
  ['CI', ['UNG THU', 'CANCER', 'HIEM NGHEO', 'CRITICAL']],
  ['ACCIDENT', ['TAI NAN', 'ACCIDENT']],
  [
    'HEALTH',
    [
      'SUC KHOE',
      'HEALTH',
      'Y TE',
      'NOI TRU',
      'HOSPITAL',
      'MEDICAL',
      'VIEN PHI',
    ],
  ],
  [
    'LIFE',
    [
      'LIFE',
      'NHAN THO',
      'TU KY',
      'LIEN KET',
      'TRON DOI',
      'HUU TRI',
      'UNIVERSAL',
      'UNIT-LINKED',
      'UNIT LINKED',
      'ENDOWMENT',
    ],
  ],
];

/**
 * COV-3: the 11_Products category first, then the product name. No match: a main product is
 * life cover, a rider is "other".
 */
export function coverageGroup(product: {
  productName?: string | null;
  productRole?: string | null;
  category?: string | null;
}): CoverageGroup {
  for (const text of [product.category, product.productName]) {
    if (!text) continue;
    const normalized = normalizeName(text);
    for (const [group, words] of GROUP_WORDS) {
      if (words.some((word) => normalized.includes(word))) return group;
    }
  }
  return product.productRole === 'Chính' ? 'LIFE' : 'OTHER';
}

export interface InsightPolicy {
  policyNo: string;
  status: string | null;
  holderClientId?: string | null;
  insuredClientId?: string | null;
  insuredName: string | null;
  premiumDueDate?: string | null;
  maturityDate: string | null;
  unpaidPremiumVnd?: number | null;
  aplDebtVnd?: number | null;
  basePremiumVnd: number | null;
  clients: {
    clientId: string;
    role: string;
    /** Stored as JSON, so it reads back as ISO text. */
    endedAt?: Date | string | null;
  }[];
  products: {
    productCode?: string;
    insuredClientId?: string | null;
    productName?: string | null;
    productRole: string;
    /** COV-3: the catalogue's category, when the product is in it (TENANT-5). */
    category?: string | null;
    sumAssuredVnd?: number | null;
    status?: string | null;
    insuredName?: string | null;
  }[];
}

/** A person known by client id, or only by a name written on a policy (PRD-3, FAM-5). */
export const personKey = (
  clientId?: string | null,
  name?: string | null,
): string => (clientId ? clientId : `name:${normalizeName(name ?? '')}`);

/**
 * COV-1: who a product line insures. A client wins; a line naming someone other than the main
 * insured belongs to that name; otherwise it is the main insured.
 */
export function insuredOf(
  policy: InsightPolicy,
  product: InsightPolicy['products'][number],
): { key: string; name: string; clientId: string | null } {
  if (product.insuredClientId)
    return {
      key: product.insuredClientId,
      name: product.insuredName ?? '',
      clientId: product.insuredClientId,
    };
  const name = product.insuredName?.trim();
  if (name && normalizeName(name) !== normalizeName(policy.insuredName ?? ''))
    return { key: personKey(null, name), name, clientId: null };
  return {
    key: personKey(policy.insuredClientId, policy.insuredName),
    name: policy.insuredName ?? '',
    clientId: policy.insuredClientId ?? null,
  };
}

export interface CoverageRow {
  key: string;
  name: string;
  clientId: string | null;
  /** COV-5: sum assured per group, active products only. */
  groups: Partial<Record<CoverageGroup, number>>;
  /** COV-4: whether any product line names this person; without it gaps are unknown. */
  hasDetail: boolean;
  gaps: CoverageGroup[];
}

/** COV-1 to COV-5: people × groups, always worked out from the product lines (never stored). */
export function coverage(
  policies: readonly InsightPolicy[],
  people: readonly { key: string; name: string; clientId: string | null }[],
): CoverageRow[] {
  const rows = new Map<string, CoverageRow>(
    people.map((person) => [
      person.key,
      { ...person, groups: {}, hasDetail: false, gaps: [] },
    ]),
  );
  for (const policy of policies) {
    for (const product of policy.products) {
      const person = insuredOf(policy, product);
      const row = rows.get(person.key);
      if (!row) continue;
      row.hasDetail = true;
      // COV-1: the product and its policy must both be in force
      const inForce =
        isActiveStatus(policy.status) &&
        (!product.status || isActiveStatus(product.status));
      if (!inForce) continue;
      const group = coverageGroup(product);
      row.groups[group] =
        (row.groups[group] ?? 0) + (product.sumAssuredVnd ?? 0);
    }
  }
  for (const row of rows.values()) {
    if (row.hasDetail)
      row.gaps = GAP_GROUPS.filter((group) => row.groups[group] === undefined);
  }
  return [...rows.values()];
}

/** Whether a client is still on a policy, in any role. */
export const onPolicy = (policy: InsightPolicy, code: string) =>
  policy.clients.some((link) => link.clientId === code && !link.endedAt);
