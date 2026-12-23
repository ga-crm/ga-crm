import { normalizeName } from '../../../common/normalize.js';
import {
  CLIENT_CONTACT_FIELDS,
  type ClientContactField,
} from '../shared/client.constants.js';
import type { LinkSource } from '../shared/client.constants.js';
import { birthDayMonthOf } from '../shared/client.rules.js';
import { planPolicies } from './policy-plan.rules.js';
import { planProducts } from '../product-import/product-plan.rules.js';
import {
  clientOf,
  writesFor,
  newSheet,
  recordChange,
  reporter,
} from './success-plan-context.rules.js';
import type { PlanContext } from './success-plan-context.rules.js';
import type {
  ExistingClient,
  Fields,
  PolicyState,
  SheetResult,
  SuccessPlan,
  SuccessPlanInput,
  SuccessUploader,
} from './success-plan.types.js';

export const SUCCESS_SHEETS = {
  clients: '02_Clients',
  policies: '03_Policies',
  products: '04_Policy_Products',
  applications: '05_Applications',
} as const;

/** A stored person without a Success code, as the planner sees them: `id:<client id>`. */
export const storedRef = (clientId: string) => `id:${clientId}`;
/** The client id behind `storedRef`, or null for a real Success code. */
export const refId = (code: string): string | null =>
  code.startsWith('id:') ? code.slice(3) : null;

export { agentsText } from './policy-plan.rules.js';

/** CUS-2: the month of a birthday, for "birthday this month" (SIG-1). */
export function birthMonthOf(fields: {
  birthDayMonth?: string;
  dob?: string;
}): number | undefined {
  if (fields.birthDayMonth) return Number(fields.birthDayMonth.slice(3, 5));
  if (fields.dob) return Number(fields.dob.slice(5, 7));
  return undefined;
}

/**
 * Sections 12.2 and 12.3 as one pure function: what sheets 02-05 of one Success file would do.
 * Validation and commit both run it, so the preview never drifts from what is written.
 */
export function planSuccess(input: SuccessPlanInput): SuccessPlan {
  const ctx: PlanContext = {
    input,
    plan: {
      sheets: {},
      clients: [],
      implicitClients: [],
      policies: [],
      applications: [],
      changes: [],
      productCodes: [],
      touchedClients: [],
      handovers: [],
      released: [],
      adoptions: [],
    },
    touched: new Set<string>(),
    states: new Map<string, PolicyState>(),
    fromFile: new Set<string>(),
    clientsOfMine: new Set<string>(),
    holderPhones: new Map<string, string>(),
  };
  const { plan } = ctx;

  // ---- 03_Policies (IMP-15 to IMP-19) -----------------------------------------------------
  if (input.policies.length > 0) {
    const sheet = newSheet();
    plan.sheets[SUCCESS_SHEETS.policies] = sheet;
    planPolicies(ctx, sheet);
  }

  // ---- 04_Policy_Products (PRD-5, PRD-6) ---------------------------------------------------
  if (input.products.length > 0) {
    const sheet = newSheet();
    plan.sheets[SUCCESS_SHEETS.products] = sheet;
    planProducts(ctx, sheet);
  }

  // ---- 05_Applications (section 12.2) ------------------------------------------------------
  if (input.applications.length > 0) {
    const sheet = newSheet();
    plan.sheets[SUCCESS_SHEETS.applications] = sheet;
    planApplications(ctx, sheet);
  }

  // ---- 02_Clients (CUS-4, section 12.2) ----------------------------------------------------
  const listed = new Set<string>();
  if (input.clients.length > 0) {
    const sheet = newSheet();
    plan.sheets[SUCCESS_SHEETS.clients] = sheet;
    planClients(ctx, sheet, listed);
  }

  planHolderPhones(ctx, listed);
  planImplicitClients(ctx, listed);

  plan.touchedClients = [...ctx.touched];
  return plan;
}

/** 05_Applications (section 12.2): the applications of the uploader's agents. */
function planApplications(ctx: PlanContext, sheet: SheetResult): void {
  const { input, plan, touched, clientsOfMine } = ctx;
  const { uploader } = input;
  const seen = new Set<string>();
  for (const row of input.applications) {
    const { applicationNo, agentCode } = row.data;
    const report = reporter(sheet, row.rowNo, applicationNo);
    const existing = input.existingApplications.get(applicationNo);
    if (seen.has(applicationNo)) report.error('duplicate_key', 'Số HSYCBH');
    else if (!input.knownAgents.has(agentCode))
      report.error('agent_not_found', 'Mã đại lý');
    else if (!writesFor(uploader, agentCode))
      report.error('out_of_scope', 'Mã đại lý');
    else if (existing && !writesFor(uploader, existing.agentCode))
      report.error('owned_by_other', 'Số HSYCBH');
    seen.add(applicationNo);
    if (report.rejected) continue;

    const set: Fields = { ...row.data };
    let changed = !existing;
    if (existing) {
      for (const [field, value] of Object.entries(row.data)) {
        if (
          field !== 'applicationNo' &&
          recordChange(
            ctx,
            'application',
            applicationNo,
            field,
            existing[field],
            value,
          )
        )
          changed = true;
      }
      if (typeof existing.clientCode === 'string')
        touched.add(existing.clientCode);
    }
    if (row.data.clientCode) {
      touched.add(row.data.clientCode);
      clientsOfMine.add(clientOf(agentCode, row.data.clientCode));
    }
    plan.applications.push({ applicationNo, isNew: !existing, set });
    if (!existing) sheet.counts.inserted++;
    else if (changed) sheet.counts.updated++;
    else sheet.counts.skipped++;
  }
}

/**
 * 02_Clients (CUS-4, section 12.2): the client records, after the sheets that say whose clients
 * they are. `listed` collects every client code of the sheet, for CUS-1.
 */
function planClients(
  ctx: PlanContext,
  sheet: SheetResult,
  listed: Set<string>,
): void {
  const { input, plan, touched } = ctx;
  const { uploader } = input;
  // A row of the GA's Google Sheet is its agent's through the policy beside it (POLICY_HOLDER)
  const link = clientsSheetLink(uploader);
  for (const row of input.clients) {
    const { clientCode } = row.data;
    const report = reporter(sheet, row.rowNo, clientCode);
    const existing = input.existingClients.get(clientCode);
    // Decided 13/12/2026 (owner), changing 06/12/2026: each agent manages only their own data, so a
    // staff file never takes or writes over a client another agent holds. The GA director's and
    // Admin's files (tenant-wide) still make the client theirs too.
    if (listed.has(clientCode)) report.error('duplicate_key', 'Mã Khách Hàng');
    else if (
      heldByOtherAgent(uploader, existing) &&
      !ctx.clientsOfMine.has(clientOf(uploader.agentCode!, clientCode))
    )
      report.error('client_of_other_agent', 'Mã Khách Hàng');
    listed.add(clientCode);
    if (report.rejected) continue;

    const set: Fields = {
      ...row.data,
      nameNorm: normalizeName(row.data.name),
    };
    // CUS-3, changed 03/12/2026: a file fills the contact data a client lacks and never replaces
    // what is there, so a number the GA typed stays
    const kept = new Set(
      CLIENT_CONTACT_FIELDS.filter((field) => existing?.[field]),
    );
    for (const field of kept) delete set[field];
    // MAN-2, as manual entry does: birthday reminders read birth_day_month, so a birth date
    // gives it unless the file has its own birth_day_month
    if (row.data.dob && !row.data.birthDayMonth)
      set.birthDayMonth = birthDayMonthOf(row.data.dob);
    const month = birthMonthOf(row.data);
    if (month !== undefined) set.birthMonth = month;
    let changed = !existing;
    if (existing) {
      for (const [field, value] of Object.entries(row.data)) {
        if (
          field !== 'clientCode' &&
          !kept.has(field as ClientContactField) &&
          recordChange(ctx, 'client', clientCode, field, existing[field], value)
        )
          changed = true;
      }
    }
    touched.add(clientCode);
    plan.clients.push({ clientCode, isNew: !existing, set, link });
    if (!existing) sheet.counts.inserted++;
    else if (changed) sheet.counts.updated++;
    else sheet.counts.skipped++;
  }
}

/**
 * Decided 13/12/2026 (owner): a client already linked to agents that do not include the uploader
 * belongs to someone else, unless the same file gives the uploader a policy of theirs
 * (`clientsOfMine`, checked by the caller). Only a staff file (not tenant-wide) is held to it; a
 * file without an agent code adds no link at all.
 */
function heldByOtherAgent(
  uploader: SuccessUploader,
  existing: ExistingClient | undefined,
): boolean {
  if (uploader.tenantWide || !uploader.agentCode || !existing) return false;
  const holders = existing.visibleAgentCodes ?? [];
  return holders.length > 0 && !holders.includes(uploader.agentCode);
}

/**
 * Decided 06/12/2026 (owner): the clients of a file are the uploader's own, whoever uploads it (the
 * GA director and Admin included); before, anyone wider than a FC only got to see them.
 */
function clientsSheetLink(
  uploader: SuccessUploader,
): { agentCode: string; source: LinkSource } | undefined {
  return uploader.agentCode
    ? { agentCode: uploader.agentCode, source: 'CLIENTS_SHEET' }
    : undefined;
}

/**
 * Decided 07/12/2026: the product file repeats the holder's phone. It fills a client who has none
 * and never replaces one (CUS-3); it gives the uploader no link to the client.
 */
function planHolderPhones(ctx: PlanContext, listed: Set<string>): void {
  for (const [clientCode, phone] of ctx.holderPhones) {
    const existing = ctx.input.existingClients.get(clientCode);
    if (!existing || existing.phone || listed.has(clientCode)) continue;
    recordChange(ctx, 'client', clientCode, 'phone', undefined, phone);
    ctx.plan.clients.push({ clientCode, isNew: false, set: { phone } });
  }
}

/** CUS-1: a holder or applicant with no client record yet gets one from the file */
function planImplicitClients(ctx: PlanContext, listed: Set<string>): void {
  const { input, plan, touched, fromFile } = ctx;
  const implicit = new Map<string, string>();
  for (const { state } of plan.policies) {
    const code = state.holderClientCode as string | undefined;
    if (
      code &&
      fromFile.has(state.policyNo) &&
      !input.existingClients.has(code) &&
      !listed.has(code)
    )
      implicit.set(code, state.holderName as string);
  }
  for (const { set } of plan.applications) {
    const code = set.clientCode as string | undefined;
    if (
      code &&
      !input.existingClients.has(code) &&
      !listed.has(code) &&
      !implicit.has(code)
    )
      implicit.set(code, set.holderName as string);
  }
  plan.implicitClients = [...implicit].map(([clientCode, name]) => ({
    clientCode,
    name,
  }));
  for (const code of implicit.keys()) touched.add(code);
}
