import { PRODUCTS_SHEET } from '../../../imports/templates/success-sheets.data.js';
import { parseSuccessRow } from '../../../imports/parsing/success-cells.rules.js';
import { planSuccess } from '../../success-import/success-plan.rules.js';
import type {
  CodedPolicyProduct,
  ExistingPolicy,
  ParsedProductRow,
  SuccessPlanInput,
} from '../../success-import/success-plan.types.js';

const FC = '9000001';
const OTHER = '9000002';
const NO = '008305501';
const HOLDER = '0001894715';
const MAIN = 'Sản phẩm bảo hiểm Liên kết đơn vị An Phát Đầu Tư Thịnh Vượng';
const HEALTH = 'Bảo Hiểm Chăm Sóc Sức Khỏe Toàn Cầu 24/7 - Nội trú';

const policy = (
  products: CodedPolicyProduct[] = [],
  agentCode = FC,
): ExistingPolicy => ({
  policyNo: NO,
  holderClientCode: HOLDER,
  holderName: 'NGUYỄN THỊ MẸ',
  insuredName: 'Trần Văn Con',
  status: 'Đang hiệu lực',
  basePremiumVnd: 14_730_000,
  agents: [{ agentCode, isServicing: true, startedAt: new Date('2026-01-01') }],
  currentAgentCodes: [agentCode],
  clients: [],
  products,
});

const row = (lineNo: number, patch: Partial<ParsedProductRow> = {}) => ({
  policyNo: NO,
  lineNo,
  productType: 'BẢO HIỂM BỔ SUNG',
  productName: HEALTH,
  insuredName: 'Trần Văn Con',
  premiumVnd: 2_730_000,
  status: 'Đang hiệu lực',
  holderCode: HOLDER,
  holderName: 'Nguyễn Thị Mẹ',
  mainInsuredName: 'TRẦN VĂN CON',
  ...patch,
});
const main = row(1, {
  productType: 'BẢO HIỂM CHÍNH',
  productName: MAIN,
  sumAssuredVnd: 1_200_000_000,
  premiumVnd: 12_000_000,
});

const plan = (
  rows: ParsedProductRow[],
  stored: ExistingPolicy | null = policy(),
  patch: Partial<SuccessPlanInput> = {},
) =>
  planSuccess({
    clients: [],
    policies: [],
    products: rows.map((data, index) => ({ rowNo: index + 3, data })),
    applications: [],
    existingClients: new Map([
      [HOLDER, { clientCode: HOLDER, visibleAgentCodes: [FC] }],
    ]),
    existingPolicies: new Map(stored ? [[NO, stored]] : []),
    existingApplications: new Map(),
    knownAgents: new Set([FC, OTHER]),
    uploader: {
      tenantWide: false,
      reach: 'OWN',
      agentCode: FC,
      scope: new Set([FC]),
    },
    now: new Date('2026-12-07T03:00:00Z'),
    ...patch,
  });
const sheetOf = (result: ReturnType<typeof plan>) =>
  result.sheets['04_Policy_Products']!;
const issues = (result: ReturnType<typeof plan>) =>
  sheetOf(result).issues.map((item) => [item.row, item.code, item.severity]);
const linesOf = (result: ReturnType<typeof plan>) =>
  result.policies[0].state.products;

describe("the insurer's product file (decided 07/12/2026)", () => {
  it('writes each product of a stored policy, and leaves the policy as the client file wrote it', () => {
    const result = plan([
      main,
      row(2, { insuredName: 'NGUYỄN THỊ MẸ', sumAssuredNote: 'Chi tiết theo điều khoản Hợp đồng' }),
      row(3, { insuredName: 'Trần Thị Chị' }),
    ]);
    expect(issues(result)).toEqual([]);
    expect(sheetOf(result).counts).toMatchObject({ inserted: 3, updated: 0 });
    const lines = linesOf(result);
    expect(lines[0]).toMatchObject({
      lineNo: 1,
      productRole: 'Chính',
      productType: 'BẢO HIỂM CHÍNH',
      sumAssuredVnd: 1_200_000_000,
      premiumVnd: 12_000_000,
    });
    expect(lines[0]).not.toHaveProperty('productCode');
    // The holder is a client on the policy; anyone else is only a name (PRD-3, CUS-6)
    expect(lines.map((line) => line.insuredCode)).toEqual(['', HOLDER, '']);
    expect(lines[1]).toMatchObject({ productRole: 'Bổ trợ' });
    expect(result.policies[0].state).toMatchObject({
      holderName: 'NGUYỄN THỊ MẸ',
      basePremiumVnd: 14_730_000,
    });
    expect(result.policies[0].state).not.toHaveProperty('phone');
    // No link to a client comes from the file
    expect(result.clients).toEqual([]);
  });

  it('the same file again changes nothing; a changed cell updates the line and is in its history', () => {
    const first = linesOf(plan([main, row(2), row(3)]));
    const again = plan([main, row(2), row(3)], policy(first));
    expect(sheetOf(again).counts).toMatchObject({
      inserted: 0,
      updated: 0,
      skipped: 3,
    });
    expect(linesOf(again)).toHaveLength(3);
    // Two lines of one product and one person (the insurer has such policies) stay two
    const changed = plan(
      [main, row(2), row(3, { status: 'Hết hiệu lực' })],
      policy(first),
    );
    expect(sheetOf(changed).counts).toMatchObject({ updated: 1, skipped: 2 });
    expect(changed.changes).toEqual([
      expect.objectContaining({
        entity: 'policy_product',
        entityKey: `${NO}/#3/`,
        field: 'status',
        newValue: 'Hết hiệu lực',
      }),
    ]);
  });

  it('a product that moved to another number, or was entered by hand, is not added twice', () => {
    const stored: CodedPolicyProduct[] = [
      { productCode: 'P001', productName: 'An Phát', productRole: 'Chính', insuredCode: '', termYears: 20 },
      { lineNo: 2, productName: HEALTH, productRole: 'Bổ trợ', productType: 'BẢO HIỂM BỔ SUNG', insuredCode: '', insuredName: 'Trần Văn Con' },
    ];
    const result = plan(
      [main, row(2, { productName: 'Bảo Hiểm Hỗ Trợ Viện Phí' }), row(3)],
      policy(stored),
      {
        productCodeOf: ({ productName }) =>
          productName === MAIN ? 'P001' : undefined,
      },
    );
    const lines = linesOf(result);
    expect(lines.map((line) => [line.lineNo, line.productName])).toEqual([
      [1, MAIN],
      [2, 'Bảo Hiểm Hỗ Trợ Viện Phí'],
      [3, HEALTH],
    ]);
    expect(lines[0]).toMatchObject({ productCode: 'P001', termYears: 20 });
    expect(sheetOf(result).counts).toMatchObject({ inserted: 1, updated: 2 });
  });

  it('a blank cell keeps what is stored; a sum and its note replace each other', () => {
    const first = linesOf(plan([main]));
    const blank = linesOf(
      plan([{ policyNo: NO, lineNo: 1, productName: MAIN }], policy(first)),
    );
    expect(blank[0]).toMatchObject({ sumAssuredVnd: 1_200_000_000, productRole: 'Chính' });
    const note = { ...main, sumAssuredVnd: undefined, sumAssuredNote: 'Chi tiết theo điều khoản Hợp đồng' };
    const noted = linesOf(plan([note], policy(first)));
    expect(noted[0]).not.toHaveProperty('sumAssuredVnd');
    expect(linesOf(plan([main], policy(noted)))[0]).not.toHaveProperty('sumAssuredNote');
  });

  it('refuses a policy not in the CRM, one another agent holds, and a number used twice', () => {
    expect(issues(plan([main, row(2)], null))).toEqual([
      [3, 'product_policy_missing', 'error'],
      [4, 'product_policy_missing', 'error'],
    ]);
    const others = plan([main], policy([], OTHER), {
      uploader: { tenantWide: true, reach: 'TENANT', agentCode: FC, scope: new Set([FC]) },
    });
    expect(issues(others)).toEqual([[3, 'policy_of_other_agent', 'error']]);
    expect(others.policies).toEqual([]);
    expect(issues(plan([main, row(1)]))).toEqual([[4, 'duplicate_key', 'error']]);
  });

  it('checks what it repeats of the client file: a difference warns once and writes nothing there', () => {
    const result = plan([
      { ...main, holderCode: '0000000009', phone: '0912345678', mainInsuredName: 'Người Khác' },
      row(2),
    ]);
    expect(issues(result)).toEqual([
      [3, 'product_holder_differs', 'warning'],
      [3, 'product_insured_differs', 'warning'],
    ]);
    expect(result.clients).toEqual([]);
    expect(linesOf(result)).toHaveLength(2);
  });

  it('CUS-3: the phone fills a holder who has none, never replaces one, and its value stays out of the history', () => {
    const phone = '0912345678';
    const result = plan([{ ...main, phone }]);
    expect(result.clients).toEqual([
      { clientCode: HOLDER, isNew: false, set: { phone } },
    ]);
    expect(result.changes).toEqual([
      expect.objectContaining({ entity: 'client', field: 'phone', newValue: '***' }),
    ]);
    const kept = plan([{ ...main, phone }], policy(), {
      existingClients: new Map([
        [HOLDER, { clientCode: HOLDER, visibleAgentCodes: [FC], phone: '0987654321' }],
      ]),
    });
    expect(kept.clients).toEqual([]);
  });

  it('reads the sum as a number or as "Chi tiết theo điều khoản Hợp đồng"; other text is an error', () => {
    const read = (cell: string | number) =>
      parseSuccessRow(
        PRODUCTS_SHEET,
        ['policyNo', 'lineNo', 'productName', 'sumAssuredVnd'],
        [NO, 1, MAIN, cell],
        'policyNo',
      );
    expect(read(200_000_000).data).toMatchObject({ sumAssuredVnd: 200_000_000 });
    expect(read('Chi tiết theo điều khoản Hợp đồng').data).toMatchObject({
      sumAssuredNote: 'Chi tiết theo điều khoản Hợp đồng',
    });
    expect(read('hai trăm triệu').issues.map((item) => item.code)).toEqual(['invalid_number']);
  });

  it('a row with neither "STT SP" nor a product code is refused', () => {
    expect(issues(plan([{ policyNo: NO, productName: MAIN }]))).toEqual([
      [3, 'required', 'error'],
    ]);
  });
});
