import { normalizeName } from '../../../common/normalize.js';
import type { PolicyAgent } from '../shared/client.entities.js';
import {
  currentAgents,
  rowHandover,
  sheetSplits,
} from '../sheet-sync/handover.rules.js';
import { clientOf, recordChange, reporter } from './success-plan-context.rules.js';
import type { PlanContext } from './success-plan-context.rules.js';
import type {
  ExistingPolicy,
  ParsedPolicyRow,
  PolicyState,
  Row,
  SheetResult,
  SuccessUploader,
} from './success-plan.types.js';

const POLICY_FIELDS = [
  'holderClientCode',
  'insuredClientCode',
  'holderName',
  'insuredName',
  'status',
  'effectiveDate',
  'maturityDate',
  'premiumFrequency',
  'premiumDueDate',
  'plannedPremiumVnd',
  'basePremiumVnd',
  'unpaidPremiumVnd',
  'aplDebtVnd',
  'hasBeneficiary',
  'contactAddress',
  'sumAssuredVnd',
  'graceEndDate',
  'assignmentType',
  'assignmentDate',
  'advancePremiumVnd',
  'totalPaidPremiumVnd',
  'basicPremiumVnd',
  'topUpPremiumVnd',
] as const;

/** IMP-21: the set of agents of a policy in one string, e.g. `9000001:60;9000003:40`. */
export const agentsText = (agents: readonly PolicyAgent[]): string =>
  agents
    .filter((agent) => !agent.endedAt)
    .map((agent) => `${agent.agentCode}:${agent.splitPercent ?? ''}`)
    .sort()
    .join(';');

/** 03_Policies (IMP-15 to IMP-19): each policy of the file, its agents and its holder / insured. */
export function planPolicies(ctx: PlanContext, sheet: SheetResult): void {
  const named = ctx.input.byRow ? agentsByPolicy(ctx.input.policies) : null;
  const groups = acceptedPolicyRows(ctx, sheet, named);
  for (const [policyNo, rows] of groups)
    planPolicy(ctx, sheet, policyNo, rows, named?.get(policyNo));
}

/** The rows that pass the row checks, grouped by policy in file order. */
function acceptedPolicyRows(
  ctx: PlanContext,
  sheet: SheetResult,
  named: ReadonlyMap<string, ReadonlySet<string>> | null,
): Map<string, Row<ParsedPolicyRow>[]> {
  const { input } = ctx;
  const seen = new Set<string>();
  const groups = new Map<string, Row<ParsedPolicyRow>[]>();
  for (const row of input.policies) {
    const { policyNo, agentCode } = row.data;
    const report = reporter(sheet, row.rowNo, policyNo);
    // IMP-9: same policy and agent twice; the first row wins
    const rowKey = `${policyNo}:${agentCode}`;
    if (seen.has(rowKey)) report.error('duplicate_key', 'Mã đại lý');
    else if (!input.knownAgents.has(agentCode))
      report.error('agent_not_found', 'Mã đại lý');
    // Every policy of a staff file is written under the uploader's own code before the plan
    // (success-planning.service.ts), so the scope only matters for a file without one
    else if (!input.uploader.tenantWide && !input.uploader.scope.has(agentCode))
      report.error('out_of_scope', 'Mã đại lý');
    else if (named) {
      const waits = rowHandover(ctx, row, named.get(policyNo)!);
      if (waits) report.error(waits.code, waits.column);
    } else if (heldByOthers(input, policyNo, agentCode))
      report.error('policy_of_other_agent', 'Số HĐBH');
    seen.add(rowKey);
    if (report.rejected) continue;
    groups.set(policyNo, [...(groups.get(policyNo) ?? []), row]);
  }
  return groups;
}

/** The agents a sheet names on each policy, so one who shares a policy may join its agent there. */
function agentsByPolicy(
  rows: readonly Row<ParsedPolicyRow>[],
): Map<string, Set<string>> {
  const named = new Map<string, Set<string>>();
  for (const { data } of rows)
    named.set(
      data.policyNo,
      (named.get(data.policyNo) ?? new Set()).add(data.agentCode),
    );
  return named;
}

/**
 * Decided 06/12/2026 (owner): whoever imports a customer's data owns it, but a policy that other
 * agents already hold stays theirs. An agent's own file (the uploader has an agent code) cannot join
 * a stored policy whose current agents do not include them, so a policy number never hands one agent
 * another's customer, phone included. A policy whose agents have all ended is free to take.
 */
export function heldByOthers(
  input: PlanContext['input'],
  policyNo: string,
  agentCode: string,
): boolean {
  if (!input.uploader.agentCode) return false;
  const current = currentAgents(input.existingPolicies.get(policyNo));
  return current.length > 0 && !current.includes(agentCode);
}

/**
 * IMP-16: a GA file lists every agent and adds up to 100%; nobody may go over 100%. Decided
 * 03/12/2026: a contract list is one agent's file whoever uploads it, so it is never the full set.
 * Decided 06/12/2026: a file that is not the full set keeps the stored agents it does not name, so
 * their shares count towards the 100% too.
 */
function checkSplits(
  uploader: SuccessUploader,
  agentFile: string | undefined,
  rows: readonly Row<ParsedPolicyRow>[],
  existing: ExistingPolicy | undefined,
): { complete: boolean; code?: string } {
  const wholeGa = uploader.tenantWide && !agentFile;
  const splits = rows.map((row) => row.data.splitPercent);
  const inFile = new Set(rows.map((row) => row.data.agentCode));
  const kept = wholeGa
    ? []
    : (existing?.agents ?? []).filter(
        (agent) => !agent.endedAt && !inFile.has(agent.agentCode),
      );
  const total = [
    ...splits,
    ...kept.map((agent) => agent.splitPercent),
  ].reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const allBlank = splits.every((value) => value === undefined);
  const complete =
    wholeGa &&
    ((allBlank && rows.length === 1) ||
      (!allBlank && Math.abs(total - 100) < 0.01));
  const invalid = total > 100.01 || (wholeGa && !complete);
  return { complete, code: invalid ? 'split_total' : undefined };
}

/** One policy of the file: its fields, agents, servicing agent and holder / insured. */
function planPolicy(
  ctx: PlanContext,
  sheet: SheetResult,
  policyNo: string,
  rows: Row<ParsedPolicyRow>[],
  named?: ReadonlySet<string>,
): void {
  const { input } = ctx;
  const existing = input.existingPolicies.get(policyNo);
  const { complete, code } = named
    ? sheetSplits(ctx, policyNo, rows, named)
    : checkSplits(input.uploader, input.agentFile, rows, existing);
  if (code) {
    for (const row of rows)
      reporter(sheet, row.rowNo, policyNo).error(code, 'Tỉ lệ chia');
    return;
  }

  const first = rows[0].data;
  const state = policyStateOf(policyNo, existing);
  let changed = !existing;

  // IMP-18: the first row of a policy carries its fields
  if (applyPolicyFields(ctx, policyNo, state, existing, first)) changed = true;
  state.holderNameNorm = normalizeName(first.holderName);
  // Decided 07/12/2026: a blank insured name keeps the one stored
  if (first.insuredName)
    state.insuredNameNorm = normalizeName(first.insuredName);

  const before = agentsText(state.agents);
  joinAgents(state, rows, complete, input.now);
  chooseServicing(sheet, policyNo, state, existing, rows);
  if (
    existing &&
    recordChange(
      ctx,
      'policy',
      policyNo,
      'agents',
      before,
      agentsText(state.agents),
    )
  ) {
    changed = true;
    // CUS-4: everyone on the policy, those the file does not name included
    const people = state.clients.filter((link) => !link.endedAt);
    for (const { clientCode } of people) ctx.touched.add(clientCode);
    if (named) release(ctx, existing, state, people);
  }

  // IMP-19 + CUS-11: the holder and main insured; a new one ends the old link
  setRole(ctx, state, first.holderClientCode, 'PO');
  if (first.insuredClientCode)
    setRole(ctx, state, first.insuredClientCode, 'LI');
  for (const { data } of rows)
    for (const code of [first.holderClientCode, first.insuredClientCode])
      if (code) ctx.clientsOfMine.add(clientOf(data.agentCode, code));

  ctx.states.set(policyNo, state);
  ctx.fromFile.add(policyNo);
  ctx.plan.policies.push({ isNew: !existing, state });
  // Each row is one agent's share of the policy, so every row counts
  const bucket = !existing ? 'inserted' : changed ? 'updated' : 'skipped';
  sheet.counts[bucket] += rows.length;
}

/** Decided 24/12/2026 (owner): the agents a confirmed handover takes off the policy let its people go. */
function release(
  ctx: PlanContext,
  existing: ExistingPolicy,
  state: PolicyState,
  people: readonly { clientCode: string }[],
): void {
  const agentCodes = currentAgents(existing).filter(
    (code) => !state.currentAgentCodes.includes(code),
  );
  if (agentCodes.length === 0) return;
  for (const clientCode of new Set(people.map((link) => link.clientCode)))
    ctx.plan.released.push({ clientCode, agentCodes });
}

/** The policy as it will be written: a copy of the stored one, or a new one. */
function policyStateOf(
  policyNo: string,
  existing: ExistingPolicy | undefined,
): PolicyState {
  return existing
    ? {
        ...existing,
        agents: existing.agents.map((agent) => ({ ...agent })),
        clients: existing.clients.map((link) => ({ ...link })),
        products: existing.products.map((product) => ({ ...product })),
      }
    : {
        policyNo,
        agents: [],
        currentAgentCodes: [],
        clients: [],
        products: [],
      };
}

/** IMP-18: the fields of the first row; true when a stored policy changes. */
function applyPolicyFields(
  ctx: PlanContext,
  policyNo: string,
  state: PolicyState,
  existing: ExistingPolicy | undefined,
  first: ParsedPolicyRow,
): boolean {
  let changed = false;
  for (const field of POLICY_FIELDS) {
    if (!(field in first)) continue;
    const value = first[field];
    if (
      existing &&
      recordChange(ctx, 'policy', policyNo, field, existing[field], value)
    )
      changed = true;
    state[field] = value;
  }
  return changed;
}

/** IMP-15 + IMP-17: the agents of the file join or are updated; a complete set ends the rest */
function joinAgents(
  state: PolicyState,
  rows: readonly Row<ParsedPolicyRow>[],
  complete: boolean,
  now: Date,
): void {
  for (const row of rows) {
    const link = state.agents.find(
      (agent) => agent.agentCode === row.data.agentCode,
    );
    const split =
      row.data.splitPercent ??
      (complete && rows.length === 1 ? 100 : undefined);
    if (link) {
      if (split !== undefined) link.splitPercent = split;
      delete link.endedAt;
      link.lastSeenAt = now;
    } else {
      state.agents.push({
        agentCode: row.data.agentCode,
        splitPercent: split,
        isServicing: false,
        startedAt: now,
        lastSeenAt: now,
      });
    }
  }
  if (complete) {
    const inFile = new Set(rows.map((row) => row.data.agentCode));
    for (const agent of state.agents) {
      if (!agent.endedAt && !inFile.has(agent.agentCode)) agent.endedAt = now;
    }
  }
}

/** CUS-12: the largest share serves; on a tie the current one stays, then file order */
function chooseServicing(
  sheet: SheetResult,
  policyNo: string,
  state: PolicyState,
  existing: ExistingPolicy | undefined,
  rows: readonly Row<ParsedPolicyRow>[],
): void {
  const current = state.agents.filter((agent) => !agent.endedAt);
  const shares = current.flatMap((agent) =>
    agent.splitPercent === undefined ? [] : [agent.splitPercent],
  );
  const top = shares.length > 0 ? Math.max(...shares) : undefined;
  const candidates = current.filter(
    (agent) => top === undefined || agent.splitPercent === top,
  );
  const fileOrder = rows.map((row) => row.data.agentCode);
  const servicing =
    candidates.find((agent) => agent.agentCode === state.servicingAgentCode) ??
    [...candidates].sort(
      (a, b) =>
        (fileOrder.indexOf(a.agentCode) + 1 || Infinity) -
        (fileOrder.indexOf(b.agentCode) + 1 || Infinity),
    )[0];
  for (const agent of state.agents)
    agent.isServicing = agent === servicing && !agent.endedAt;
  if (
    existing?.servicingAgentCode &&
    servicing?.agentCode !== existing.servicingAgentCode
  ) {
    reporter(sheet, rows[0].rowNo, policyNo).warn('servicing_changed');
  }
  state.servicingAgentCode = servicing?.agentCode;
  state.currentAgentCodes = current.map((agent) => agent.agentCode);
}

/** IMP-19 + CUS-11: the client holds this role on the policy; another holder of it is ended. */
function setRole(
  ctx: PlanContext,
  state: PolicyState,
  clientCode: string,
  role: 'PO' | 'LI',
): void {
  const { touched } = ctx;
  const { now } = ctx.input;
  for (const link of state.clients) {
    if (
      link.role === role &&
      link.source === 'POLICY' &&
      !link.endedAt &&
      link.clientCode !== clientCode
    ) {
      link.endedAt = now;
      touched.add(link.clientCode);
    }
  }
  const same = state.clients.find(
    (link) =>
      link.clientCode === clientCode &&
      link.role === role &&
      link.source === 'POLICY',
  );
  if (same) delete same.endedAt;
  else state.clients.push({ clientCode, role, source: 'POLICY' });
  touched.add(clientCode);
}
