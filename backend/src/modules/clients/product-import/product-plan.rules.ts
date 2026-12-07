import { planProductFile } from './product-file-plan.rules.js';
import { insureOnPolicy, policyOfProduct } from './product-policy.rules.js';
import {
  recordChange,
  reporter,
} from '../success-import/success-plan-context.rules.js';
import type { PlanContext } from '../success-import/success-plan-context.rules.js';
import type {
  CodedPolicyProduct,
  Fields,
  ParsedProductRow,
  PolicyState,
  Row,
  SheetResult,
} from '../success-import/success-plan.types.js';

const PRODUCT_FIELDS = [
  'productName',
  'productRole',
  'sumAssuredVnd',
  'annualPremiumVnd',
  'plan',
  'startDate',
  'status',
] as const;

/**
 * 04_Policy_Products (PRD-5, PRD-6): the product lines of the policies, after 03_Policies. Decided
 * 07/12/2026: a row with "STT SP" is one of the insurer's product file, keyed by that number.
 */
export function planProducts(ctx: PlanContext, sheet: SheetResult): void {
  const seen = new Set<string>();
  const numbered: Row<ParsedProductRow>[] = [];
  for (const row of ctx.input.products) {
    if (row.data.lineNo !== undefined) numbered.push(row);
    else planProduct(ctx, sheet, seen, row);
  }
  planProductFile(ctx, sheet, numbered);
}

function planProduct(
  ctx: PlanContext,
  sheet: SheetResult,
  seen: Set<string>,
  row: Row<ParsedProductRow>,
): void {
  const { policyNo, productCode, productRole } = row.data;
  const insuredCode = row.data.insuredCode ?? '';
  const report = reporter(sheet, row.rowNo, policyNo);
  // A row with no "STT SP" names its product by code
  if (!productCode || !productRole) {
    report.error('required', productCode ? 'product_role' : 'product_code');
    return;
  }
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

  applyProduct(ctx, sheet, state, row.data, productRole, key, insuredCode);
  insureOnPolicy(ctx, state, insuredCode);
}

/** A new product line, or the fields of the stored one (IMP-21). */
function applyProduct(
  ctx: PlanContext,
  sheet: SheetResult,
  state: PolicyState,
  data: ParsedProductRow,
  productRole: string,
  key: string,
  insuredCode: string,
): void {
  const { productCode } = data;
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
      productRole,
    };
    for (const field of PRODUCT_FIELDS) {
      if (field in data) (fresh as unknown as Fields)[field] = data[field];
    }
    state.products.push(fresh);
    sheet.counts.inserted++;
  } else {
    let changed = false;
    for (const field of PRODUCT_FIELDS) {
      if (!(field in data)) continue;
      if (
        recordChange(
          ctx,
          'policy_product',
          key,
          field,
          product[field],
          data[field],
        )
      )
        changed = true;
      (product as unknown as Fields)[field] = data[field];
    }
    if (changed) sheet.counts.updated++;
    else sheet.counts.skipped++;
  }
}
