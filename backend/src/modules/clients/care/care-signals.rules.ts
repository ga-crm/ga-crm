import {
  isActiveStatus,
  isLapsedStatus,
} from '../shared/client-links.rules.js';
import type { CoverageRow, InsightPolicy } from './coverage.rules.js';

/** Section 10.11 */
export const SIGNAL_CODES = [
  'PREMIUM_DUE',
  'UNPAID',
  'APL',
  'MATURITY',
  'NOT_ACTIVE',
  'LAPSED',
  'BIRTHDAY',
  'GAP',
  'FAMILY_UNCOVERED',
] as const;
export type SignalCode = (typeof SIGNAL_CODES)[number];

export interface Signal {
  code: SignalCode;
  /** The values the screen puts into its sentence. */
  values: Record<string, string | number>;
}

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
const addMonths = (date: string, months: number) => {
  const [year, month, day] = date.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, day));
  return target.toISOString().slice(0, 10);
};

/** SIG-1: the date windows of the signals, from today in Vietnam (`YYYY-MM-DD`). */
export const signalWindows = (today: string) => ({
  dueUntil: addDays(today, 30),
  maturityUntil: addMonths(today, 12),
  month: Number(today.slice(5, 7)),
});

/** Section 10.11: a client's care opportunities. They are events, never product advice. */
export function signals(input: {
  client: {
    id: string;
    birthMonth?: number | null;
    birthDayMonth?: string | null;
    dob?: string | null;
    lapsedPolicies?: number | null;
  };
  policies: readonly InsightPolicy[];
  coverage: readonly CoverageRow[];
  /** The family rows, so FAMILY_UNCOVERED can name them. */
  family: readonly { key: string; name: string }[];
  today: string;
}): Signal[] {
  const { client, today } = input;
  const window = signalWindows(today);
  const result: Signal[] = [];
  let notActive = false;
  for (const policy of input.policies) {
    if (policySignals(policy, client.id, today, window, result))
      notActive = true;
  }
  if (!notActive && (client.lapsedPolicies ?? 0) > 0)
    result.push({ code: 'LAPSED', values: { count: client.lapsedPolicies! } });
  // CUS-2: the month comes from `birthDayMonth`, or from the birth date when Success sends no day
  if (client.birthMonth === window.month)
    result.push({
      code: 'BIRTHDAY',
      values: {
        date:
          client.birthDayMonth ??
          (client.dob
            ? `${client.dob.slice(8, 10)}/${client.dob.slice(5, 7)}`
            : ''),
      },
    });
  for (const row of input.coverage) {
    if (row.gaps.length > 0)
      result.push({
        code: 'GAP',
        values: { name: row.name, groups: row.gaps.join(',') },
      });
  }
  for (const member of input.family) {
    const row = input.coverage.find((item) => item.key === member.key);
    const covered =
      !!row && Object.values(row.groups).some((value) => value !== undefined);
    if (!covered)
      result.push({ code: 'FAMILY_UNCOVERED', values: { name: member.name } });
  }
  return result;
}

/**
 * Section 10.11: the signals one policy gives the client, pushed onto `result`. True when the
 * policy is NOT_ACTIVE (lapsed or ended, CUS-10), which replaces LAPSED.
 */
function policySignals(
  policy: InsightPolicy,
  clientId: string,
  today: string,
  window: ReturnType<typeof signalWindows>,
  result: Signal[],
): boolean {
  const mine = policy.clients
    .filter((link) => link.clientId === clientId && !link.endedAt)
    .map((link) => link.role);
  const holder = mine.includes('PO');
  const active = isActiveStatus(policy.status);
  if (
    holder &&
    active &&
    policy.premiumDueDate &&
    policy.premiumDueDate >= today &&
    policy.premiumDueDate <= window.dueUntil
  )
    result.push({
      code: 'PREMIUM_DUE',
      values: {
        policyNo: policy.policyNo,
        date: policy.premiumDueDate,
        amount: policy.basePremiumVnd ?? 0,
      },
    });
  if (holder && (policy.unpaidPremiumVnd ?? 0) > 0)
    result.push({
      code: 'UNPAID',
      values: { policyNo: policy.policyNo, amount: policy.unpaidPremiumVnd! },
    });
  if (holder && (policy.aplDebtVnd ?? 0) > 0)
    result.push({
      code: 'APL',
      values: { policyNo: policy.policyNo, amount: policy.aplDebtVnd! },
    });
  if (
    mine.length > 0 &&
    active &&
    !!policy.maturityDate &&
    policy.maturityDate >= today &&
    policy.maturityDate <= window.maturityUntil
  )
    result.push({
      code: 'MATURITY',
      values: { policyNo: policy.policyNo, date: policy.maturityDate! },
    });
  // CUS-10 (decided 21/12/2026, owner): only a lapsed or ended policy, not one still waiting to be
  // issued; a policy added with its number only has no status yet
  if (mine.length > 0 && isLapsedStatus(policy.status)) {
    result.push({
      code: 'NOT_ACTIVE',
      values: { policyNo: policy.policyNo, status: policy.status! },
    });
    return true;
  }
  return false;
}

/** SIG-1: the signal tabs of the client list, and the signals each one gathers. */
export const LIST_SIGNALS = [
  'due',
  'debt',
  'maturity',
  'birthday',
  'lapsed',
] as const;
export type ListSignal = (typeof LIST_SIGNALS)[number];
const LIST_SIGNAL_CODES: Record<ListSignal, readonly SignalCode[]> = {
  due: ['PREMIUM_DUE'],
  debt: ['UNPAID', 'APL'],
  maturity: ['MATURITY'],
  birthday: ['BIRTHDAY'],
  lapsed: ['NOT_ACTIVE', 'LAPSED'],
};

/** SIG-1 + CUS-14: the signal labels of a list row, from the same rules as the client page. */
export function listFlags(
  list: readonly Signal[],
): Record<ListSignal, boolean> {
  const codes = new Set(list.map((signal) => signal.code));
  return Object.fromEntries(
    LIST_SIGNALS.map((tab) => [
      tab,
      LIST_SIGNAL_CODES[tab].some((code) => codes.has(code)),
    ]),
  ) as Record<ListSignal, boolean>;
}
