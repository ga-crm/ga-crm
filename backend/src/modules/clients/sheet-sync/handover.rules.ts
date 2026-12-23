import type { PlanContext } from '../success-import/success-plan-context.rules.js';
import type {
  ExistingPolicy,
  ParsedPolicyRow,
  Row,
} from '../success-import/success-plan.types.js';

/**
 * Decided 24/12/2026 (owner): a Google Sheet that names another agent for a policy or a client the
 * CRM already has is stopped until the GA director confirms, one policy or client at a time.
 */
export interface Handover {
  /** POLICY: the policy goes to the agents of the sheet. CLIENT: one more agent looks after them. */
  kind: 'POLICY' | 'CLIENT';
  /** The policy number, or the client's Success code. */
  key: string;
  /** The agents in the CRM when it was asked; a confirmation is only good for these. */
  from: string[];
  to: string[];
}

/** A handover the sheet asks for, and the row and column that ask. */
export interface WantedHandover extends Handover {
  row: number;
  column: string;
  clientCode: string;
  clientName: string;
}

/** The same for the one who asks and the one who confirms, whatever the order of the agents. */
export const handoverId = ({ kind, key, from, to }: Handover): string =>
  [kind, key, [...from].sort().join('+'), [...to].sort().join('+')].join(':');

const TOLERANCE = 0.2;

export const currentAgents = (policy: ExistingPolicy | undefined): string[] =>
  (policy?.agents ?? [])
    .filter((agent) => !agent.endedAt)
    .map((agent) => agent.agentCode);

const confirmed = (ctx: PlanContext, wanted: Handover): boolean => {
  const id = handoverId(wanted);
  return (ctx.input.handovers ?? []).some((item) => handoverId(item) === id);
};

/** True when confirmed; otherwise it is asked for, once per policy or client and agent. */
function handedOver(
  ctx: PlanContext,
  row: Row<ParsedPolicyRow>,
  column: string,
  wanted: Handover,
  client: { code: string; name: string },
): boolean {
  if (confirmed(ctx, wanted)) return true;
  const id = handoverId(wanted);
  if (!ctx.plan.handovers.some((item) => handoverId(item) === id))
    ctx.plan.handovers.push({
      ...wanted,
      row: row.rowNo,
      column,
      clientCode: client.code,
      clientName: client.name,
    });
  return false;
}

/** The policy going from all its agents to those the sheet names. */
export const policyHandover = (
  policyNo: string,
  existing: ExistingPolicy | undefined,
  named: Iterable<string>,
): Handover => ({
  kind: 'POLICY',
  key: policyNo,
  from: currentAgents(existing),
  to: [...named],
});

/**
 * What keeps a row of the sheet from its agent: the agent is new on a policy others hold, or the
 * policy brings them a client (holder or main insured) others look after, whose phone they would
 * come to see. Null when nothing does.
 */
export function rowHandover(
  ctx: PlanContext,
  row: Row<ParsedPolicyRow>,
  named: ReadonlySet<string>,
): { code: string; column: string } | null {
  const { data } = row;
  const { agentCode, policyNo } = data;
  const existing = ctx.input.existingPolicies.get(policyNo);
  const current = currentAgents(existing);
  const holdersOf = (code: string) =>
    ctx.input.existingClients.get(code)?.visibleAgentCodes;
  // A policy whose agents have all ended is free to take, its people are not
  const onPolicy = new Set(
    current.length > 0
      ? existing!.clients
          .filter((link) => !link.endedAt)
          .map((link) => link.clientCode)
      : [],
  );
  if (current.length > 0 && !current.includes(agentCode)) {
    const sharesIt = current.some((code) => named.has(code));
    // Someone the file does not name is not loaded: their agents are not known, so it asks
    const seesAll = [...onPolicy].every((code) => {
      const holders = holdersOf(code);
      return holders?.length === 0 || holders?.includes(agentCode);
    });
    const holder = { code: data.holderClientCode, name: data.holderName };
    if (
      (!sharesIt || !seesAll) &&
      !handedOver(
        ctx,
        row,
        'Số HĐBH',
        policyHandover(policyNo, existing, named),
        holder,
      )
    )
      return { code: 'policy_agent_differs', column: 'Số HĐBH' };
  }
  const people = [
    { code: data.holderClientCode, name: data.holderName, column: 'Mã KH BMBH' },
    {
      code: data.insuredClientCode,
      name: data.insuredName ?? '',
      column: 'Mã NĐBH chính',
    },
  ];
  for (const { code, name, column } of people) {
    if (!code || onPolicy.has(code)) continue;
    const from = holdersOf(code) ?? [];
    if (from.length === 0 || from.includes(agentCode)) continue;
    const wanted: Handover = {
      kind: 'CLIENT',
      key: code,
      from: [...from],
      to: [agentCode],
    };
    if (!handedOver(ctx, row, column, wanted, { code, name }))
      return { code: 'client_agent_differs', column };
  }
  return null;
}

/**
 * IMP-16 for a sheet: the shares of the agents it names, and of those only the CRM has, make 100%.
 * Too much because of the latter means somebody left the policy, which the director confirms. A
 * blank share is the one stored.
 */
export function sheetSplits(
  ctx: PlanContext,
  policyNo: string,
  rows: readonly Row<ParsedPolicyRow>[],
  named: ReadonlySet<string>,
): { complete: boolean; code?: string } {
  const existing = ctx.input.existingPolicies.get(policyNo);
  const stored = new Map(
    (existing?.agents ?? [])
      .filter((agent) => !agent.endedAt)
      .map((agent) => [agent.agentCode, agent.splitPercent ?? 0]),
  );
  const whole = policyHandover(policyNo, existing, named);
  const complete = confirmed(ctx, whole);
  const sum = (values: Iterable<number>) =>
    [...values].reduce((total, value) => total + value, 0);
  const mine = sum(
    rows.map(
      ({ data }) => data.splitPercent ?? stored.get(data.agentCode) ?? 0,
    ),
  );
  const others = complete
    ? 0
    : sum(
        [...stored].flatMap(([code, share]) => (named.has(code) ? [] : share)),
      );
  if (mine > 100.01) return { complete, code: 'split_total' };
  if (mine + others > 100.01) {
    const { data } = rows[0];
    const holder = { code: data.holderClientCode, name: data.holderName };
    handedOver(ctx, rows[0], 'Tỉ lệ chia', whole, holder);
    return { complete, code: 'policy_agent_left' };
  }
  // A row of the policy refused for something else would only be reported twice
  const allRead = rows.length === named.size;
  if (
    allRead &&
    rows.some(({ data }) => data.splitPercent !== undefined) &&
    mine + others < 100 - TOLERANCE
  )
    return { complete, code: 'split_incomplete' };
  return { complete };
}
