import { normalizeName } from '../../../common/normalize.js';
import { heldByOthers } from '../success-import/policy-plan.rules.js';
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

type FileRow = Row<ParsedProductRow>;
type Report = ReturnType<typeof reporter>;

/** What a row writes on its line; a blank cell keeps what is stored (IMP-5). */
const LINE_FIELDS = [
  'lineNo',
  'productType',
  'productName',
  'insuredName',
  'sumAssuredVnd',
  'sumAssuredNote',
  'premiumVnd',
  'status',
] as const;

const norm = (value: unknown) =>
  typeof value === 'string' ? normalizeName(value) : '';

/**
 * Decided 07/12/2026 (owner): the insurer's product file, every product of each policy. The policy
 * number and "STT SP" are the key, so sending the file again updates and never repeats a line. The
 * file says nothing about who holds the policy: what it repeats of the client file (client code,
 * holder, main insured) is only checked, and a difference is a warning.
 */
export function planProductFile(
  ctx: PlanContext,
  sheet: SheetResult,
  rows: readonly FileRow[],
): void {
  const groups = new Map<string, { row: FileRow; report: Report }[]>();
  const seen = new Set<string>();
  for (const row of rows) {
    const { policyNo, lineNo, productName } = row.data;
    const report = reporter(sheet, row.rowNo, policyNo);
    const key = `${policyNo}/${lineNo}`;
    if (seen.has(key)) report.error('duplicate_key', 'STT SP');
    else if (!productName) report.error('required', 'Tên sản phẩm');
    seen.add(key);
    if (report.rejected) continue;
    groups.set(policyNo, [...(groups.get(policyNo) ?? []), { row, report }]);
  }
  for (const [policyNo, group] of groups)
    planGroup(ctx, sheet, policyNo, group);
}

/** The products of one policy of the file. */
function planGroup(
  ctx: PlanContext,
  sheet: SheetResult,
  policyNo: string,
  group: readonly { row: FileRow; report: Report }[],
): void {
  const { agentCode, tenantWide } = ctx.input.uploader;
  // Decided 06/12/2026: a policy another agent holds stays theirs, its products too. Decided
  // 11/12/2026 (owner): the GA director and Admin, who alone import this file, add products to any
  // policy of the GA; the policy stays with its agents
  const problem =
    agentCode && !tenantWide && heldByOthers(ctx.input, policyNo, agentCode)
      ? 'policy_of_other_agent'
      : null;
  const state = problem ? undefined : policyOfProduct(ctx, policyNo);
  if (!state) {
    for (const { report } of group)
      report.error(problem ?? 'product_policy_missing', 'Số HĐBH');
    return;
  }
  checkPolicy(ctx, state, group[0].row.data, group[0].report);
  const data = group.map(({ row }) => row.data);
  const stored = matchLines(ctx, state, data);
  const written = new Set(
    data.map((row, index) => applyRow(ctx, sheet, state, row, stored[index])),
  );
  for (const row of data) noteProductCode(ctx, row);
  // A stored line the file lists no more stays, without a number another product now has
  const numbers = new Set(data.map((row) => row.lineNo));
  for (const line of state.products)
    if (!written.has(line) && numbers.has(line.lineNo)) delete line.lineNo;
  const place = (line: CodedPolicyProduct) =>
    line.lineNo ?? Number.MAX_SAFE_INTEGER;
  state.products.sort((a, b) => place(a) - place(b));
}

/** What the file repeats of the policy against the CRM, and the holder's phone when it agrees. */
function checkPolicy(
  ctx: PlanContext,
  state: PolicyState,
  row: ParsedProductRow,
  report: Report,
): void {
  const holder = state.holderClientCode as string | undefined;
  if (row.holderCode && holder && row.holderCode !== holder)
    report.warn('product_holder_differs', 'Mã Khách Hàng');
  else if (row.holderName && norm(row.holderName) !== norm(state.holderName))
    report.warn('product_holder_differs', 'Bên mua BH');
  else if (row.phone && holder && row.holderCode === holder)
    ctx.holderPhones.set(holder, ctx.holderPhones.get(holder) ?? row.phone);
  if (
    row.mainInsuredName &&
    state.insuredName &&
    norm(row.mainInsuredName) !== norm(state.insuredName)
  )
    report.warn('product_insured_differs', 'NĐBH chính');
}

/**
 * The client code of a product's insured person when they are on the policy already: the main
 * insured or the holder, by name. Anyone else is known only by name (PRD-3): naming a person never
 * reaches another agent's client (CUS-6).
 */
function codeOfInsured(state: PolicyState, name: string | undefined): string {
  if (!name) return '';
  const main = state.insuredClientCode as string | undefined;
  if (main && norm(name) === norm(state.insuredName)) return main;
  const holder = state.holderClientCode as string | undefined;
  return holder && norm(name) === norm(state.holderName) ? holder : '';
}

/** One person, however a line names them; none is the main insured (section 19.5). */
function personOf(
  state: PolicyState,
  line: { insuredCode?: string; insuredName?: string },
): string {
  const { insuredCode: code, insuredName: name } = line;
  if (code ? code === state.insuredClientCode : !name)
    return norm(state.insuredName);
  if (code && code === state.holderClientCode) return norm(state.holderName);
  return name ? norm(name) : `code:${code}`;
}

/**
 * The stored line of each row, undefined for a new one. First the same number with the same
 * product; then the same product of the same person under another number, or with none (entered by
 * hand, or from 04_Policy_Products), so it is not added twice; last the same number, which the
 * insurer renamed.
 */
function matchLines(
  ctx: PlanContext,
  state: PolicyState,
  rows: readonly ParsedProductRow[],
): (CodedPolicyProduct | undefined)[] {
  const found = rows.map((): CodedPolicyProduct | undefined => undefined);
  const free = new Set(state.products);
  const pass = (
    same: (line: CodedPolicyProduct, row: ParsedProductRow) => boolean,
  ) =>
    rows.forEach((row, index) => {
      if (found[index]) return;
      const line = [...free].find((item) => same(item, row));
      if (!line) return;
      found[index] = line;
      free.delete(line);
    });
  const sameProduct = (line: CodedPolicyProduct, row: ParsedProductRow) => {
    const code = codeOf(ctx, row);
    return (
      norm(line.productName) === norm(row.productName) ||
      (!!code && line.productCode === code)
    );
  };
  const sameType = (line: CodedPolicyProduct, row: ParsedProductRow) =>
    !line.productType ||
    !row.productType ||
    norm(line.productType) === norm(row.productType);
  const sameNo = (line: CodedPolicyProduct, row: ParsedProductRow) =>
    line.lineNo === row.lineNo;
  pass(
    (line, row) =>
      sameNo(line, row) && sameProduct(line, row) && sameType(line, row),
  );
  pass(
    (line, row) =>
      sameProduct(line, row) &&
      sameType(line, row) &&
      personOf(state, line) === personOf(state, row),
  );
  pass(sameNo);
  return found;
}

/** PRD-6: only "BẢO HIỂM CHÍNH" is the main product; every other kind is added to it. */
const roleOf = (type: string | undefined) =>
  norm(type) === 'BAO HIEM CHINH' ? 'Chính' : 'Bổ trợ';

/**
 * Decided 09/12/2026 (confirmed 10/12/2026): a row that gives "Mã sản phẩm" is that product, known
 * to the catalogue or not; one that does not is found by type and name (decided 09/12/2026).
 */
const codeOf = (ctx: PlanContext, row: ParsedProductRow) =>
  row.productCode ?? ctx.input.productCodeOf?.(row);

/** The codes the file gives, for the queue of codes the catalogue lacks (decided 09/12/2026). */
function noteProductCode(ctx: PlanContext, row: ParsedProductRow): void {
  if (!row.productCode) return;
  const codes = ctx.plan.productCodes;
  let seen = codes.find((item) => item.productCode === row.productCode);
  if (!seen) {
    seen = {
      productCode: row.productCode,
      productRole: roleOf(row.productType),
      policyNos: [],
    };
    codes.push(seen);
  }
  seen.productName ??= row.productName;
  seen.productType ??= row.productType;
  seen.baseCode ??= row.baseCode;
  if (!seen.policyNos.includes(row.policyNo)) seen.policyNos.push(row.policyNo);
}

/** A new line, or what changed on the stored one (IMP-21). */
function applyRow(
  ctx: PlanContext,
  sheet: SheetResult,
  state: PolicyState,
  row: ParsedProductRow,
  stored: CodedPolicyProduct | undefined,
): CodedPolicyProduct {
  const line: CodedPolicyProduct = stored ?? {
    insuredCode: '',
    productRole: roleOf(row.productType),
  };
  if (!stored) state.products.push(line);
  if (row.insuredName) line.insuredCode = codeOfInsured(state, row.insuredName);
  const renamed = norm(line.productName) !== norm(row.productName);
  // A blank type cell keeps the stored type (IMP-5), which the code goes by
  const code = codeOf(ctx, {
    ...row,
    productType: row.productType ?? line.productType,
  });
  if (code) line.productCode = code;
  else if (renamed) delete line.productCode;

  const next: Fields = {};
  for (const field of LINE_FIELDS)
    if (row[field] !== undefined) next[field] = row[field];
  if (row.productType) next.productRole = roleOf(row.productType);
  // A sum and the note that stands in its place replace each other
  if (row.sumAssuredNote) next.sumAssuredVnd = undefined;
  else if (row.sumAssuredVnd !== undefined) next.sumAssuredNote = undefined;

  const target = line as unknown as Fields;
  const key = `${state.policyNo}/#${row.lineNo}/${line.insuredCode}`;
  let changed = false;
  for (const [field, value] of Object.entries(next)) {
    if (
      stored &&
      recordChange(ctx, 'policy_product', key, field, target[field], value)
    )
      changed = true;
    if (value === undefined) delete target[field];
    else target[field] = value;
  }
  insureOnPolicy(ctx, state, line.insuredCode);
  sheet.counts[!stored ? 'inserted' : changed ? 'updated' : 'skipped']++;
  return line;
}
