import { recordChange, reporter } from './success-plan-context.rules.js';
import type { PlanContext } from './success-plan-context.rules.js';
import type {
  CodedPolicyProduct,
  Fields,
  ParsedProductRow,
  PolicyState,
  Row,
  SheetResult,
} from './success-plan.types.js';

const PRODUCT_FIELDS = [
  'productName',
  'productRole',
  'sumAssuredVnd',
  'annualPremiumVnd',
  'plan',
  'startDate',
  'status',
] as const;

/** 04_Policy_Products (PRD-5, PRD-6): the product lines of the policies, after 03_Policies. */
export function planProducts(ctx: PlanContext, sheet: SheetResult): void {
  const seen = new Set<string>();
  for (const row of ctx.input.products) planProduct(ctx, sheet, seen, row);
}

function planProduct(
  ctx: PlanContext,
  sheet: SheetResult,
  seen: Set<string>,
  row: Row<ParsedProductRow>,
): void {
  const { policyNo, productCode } = row.data;
  const insuredCode = row.data.insuredCode ?? '';
  const report = reporter(sheet, row.rowNo, policyNo);
  const key = `${policyNo}/${productCode}/${insuredCode}`;
  if (seen.has(key)) {
    report.error('duplicate_key', 'product_code');
    return;
  }
  seen.add(key);

  const state = policyOfProduct(ctx, policyNo);
  if (!state) {
    report.error('policy_not_found', 'Số HĐBH');
    return;
  }

  applyProduct(ctx, sheet, state, row, key, insuredCode);
  // IMP-19: the insured person of a product is an LI of the policy
  if (
    insuredCode &&
    !state.clients.some(
      (link) =>
        link.clientCode === insuredCode && link.role === 'LI' && !link.endedAt,
    )
  ) {
    state.clients.push({
      clientCode: insuredCode,
      role: 'LI',
      source: 'PRODUCT',
    });
  }
  if (insuredCode) ctx.touched.add(insuredCode);
}

/**
 * The policy a product line belongs to, or undefined when it may not be written. A stored policy
 * the file does not list joins the plan here.
 */
function policyOfProduct(
  ctx: PlanContext,
  policyNo: string,
): PolicyState | undefined {
  const { input } = ctx;
  const { uploader } = input;
  let state = ctx.states.get(policyNo);
  if (!state) {
    const existing = input.existingPolicies.get(policyNo);
    // Section 12.2: the policy is in this file, or already stored and in scope
    if (
      !existing ||
      !(
        uploader.tenantWide ||
        existing.currentAgentCodes.some((code) => uploader.scope.has(code))
      )
    ) {
      return undefined;
    }
    state = {
      ...existing,
      products: existing.products.map((product) => ({ ...product })),
      clients: existing.clients.map((link) => ({ ...link })),
      agents: existing.agents.map((agent) => ({ ...agent })),
    };
    ctx.states.set(policyNo, state);
    ctx.plan.policies.push({ isNew: false, state });
  }
  return state;
}

/** A new product line, or the fields of the stored one (IMP-21). */
function applyProduct(
  ctx: PlanContext,
  sheet: SheetResult,
  state: PolicyState,
  row: Row<ParsedProductRow>,
  key: string,
  insuredCode: string,
): void {
  const { productCode } = row.data;
  // Section 19.5: blank means the main insured, which a line entered by hand names by code
  const main = state.insuredClientCode as string | undefined;
  const samePerson = (stored: string) =>
    stored === insuredCode ||
    (!!main &&
      ((stored === main && insuredCode === '') ||
        (stored === '' && insuredCode === main)));
  const product = state.products.find(
    (item) => item.productCode === productCode && samePerson(item.insuredCode),
  );
  if (!product) {
    const fresh: CodedPolicyProduct = {
      productCode,
      insuredCode,
      productRole: row.data.productRole,
    };
    for (const field of PRODUCT_FIELDS) {
      if (field in row.data)
        (fresh as unknown as Fields)[field] = row.data[field];
    }
    state.products.push(fresh);
    sheet.counts.inserted++;
  } else {
    let changed = false;
    for (const field of PRODUCT_FIELDS) {
      if (!(field in row.data)) continue;
      if (
        recordChange(
          ctx,
          'policy_product',
          key,
          field,
          product[field],
          row.data[field],
        )
      )
        changed = true;
      (product as unknown as Fields)[field] = row.data[field];
    }
    if (changed) sheet.counts.updated++;
    else sheet.counts.skipped++;
  }
}
