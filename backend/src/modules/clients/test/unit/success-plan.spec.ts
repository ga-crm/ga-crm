import type { PolicyAgent } from '../../shared/client.entities.js';
import {
  normalizeGender,
  parseDateTime,
  parseDayMonth,
  parseKey,
  parsePercent,
  parseSuccessRow,
} from '../../../imports/parsing/success-cells.rules.js';
import type {
  ExistingPolicy,
  ParsedClientRow,
  ParsedPolicyRow,
  SuccessPlanInput,
} from '../../success-import/success-plan.types.js';
import {
  agentsText,
  planSuccess,
} from '../../success-import/success-plan.rules.js';
import {
  CLIENTS_SHEET,
  POLICIES_SHEET,
} from '../../../imports/templates/success-sheets.data.js';

const NOW = new Date('2026-11-10T03:00:00Z');
const FC = '9000001';
const FC2 = '9000003';
const UM = '9000002';
const OTHER = '9000099';

const policyRow = (patch: Partial<ParsedPolicyRow> = {}): ParsedPolicyRow => ({
  policyNo: '000000001',
  holderClientCode: '0000000001',
  insuredClientCode: '0000000001',
  agentCode: FC,
  holderName: 'Nguyễn Văn Khách',
  insuredName: 'Nguyễn Văn Khách',
  status: 'Đang hiệu lực',
  effectiveDate: '2024-06-01',
  maturityDate: '2044-06-01',
  premiumFrequency: 'Năm',
  basePremiumVnd: 12_000_000,
  ...patch,
});

const existingPolicy = (
  agents: Partial<PolicyAgent>[],
  servicing?: string,
): ExistingPolicy => ({
  ...policyRow(),
  holderNameNorm: 'NGUYEN VAN KHACH',
  insuredNameNorm: 'NGUYEN VAN KHACH',
  servicingAgentCode: servicing,
  agents: agents.map((agent) => ({
    agentCode: agent.agentCode!,
    splitPercent: agent.splitPercent,
    isServicing: agent.agentCode === servicing,
    startedAt: new Date('2024-01-01'),
    endedAt: agent.endedAt,
  })),
  currentAgentCodes: agents
    .filter((agent) => !agent.endedAt)
    .map((agent) => agent.agentCode!),
  clients: [
    { clientCode: '0000000001', role: 'PO', source: 'POLICY' },
    { clientCode: '0000000001', role: 'LI', source: 'POLICY' },
  ],
  products: [],
});

const fcUploader = {
  tenantWide: false,
  reach: 'OWN' as const,
  agentCode: FC,
  scope: new Set([FC]),
};
const gaUploader = {
  tenantWide: true,
  reach: 'TENANT' as const,
  scope: new Set<string>(),
};

const input = (patch: Partial<SuccessPlanInput>): SuccessPlanInput => ({
  clients: [],
  policies: [],
  products: [],
  applications: [],
  existingClients: new Map(),
  existingPolicies: new Map(),
  existingApplications: new Map(),
  knownAgents: new Set([FC, FC2, UM]),
  uploader: fcUploader,
  now: NOW,
  ...patch,
});
const rows = <T>(...items: T[]) =>
  items.map((data, index) => ({ rowNo: index + 2, data }));
const codes = (plan: ReturnType<typeof planSuccess>, sheet: string) =>
  plan.sheets[sheet as '03_Policies']!.issues.map((issue) => [
    issue.row,
    issue.code,
  ]);

describe('Success cells', () => {
  it('IMP-6: keys keep their leading zeros, and lost ones come back with a warning', () => {
    expect(parseKey('clientKey', '0000000001')).toEqual({
      key: '0000000001',
      padded: false,
    });
    expect(parseKey('clientKey', '1')).toEqual({
      key: '0000000001',
      padded: true,
    });
    expect(parseKey('policyKey', '1234')).toEqual({
      key: '000001234',
      padded: true,
    });
    expect(parseKey('clientKey', '12345678901')).toBeNull();
    expect(parseKey('clientKey', 'ABC')).toBeNull();
    expect(parseKey('applicationKey', 'A0001')).toEqual({
      key: 'A0001',
      padded: false,
    });
    expect(parseKey('applicationKey', 'A0')).toBeNull();
  });

  it('IMP-8: percentages, date-times and day-months in the formats people write', () => {
    expect(parsePercent('60%')).toBe(60);
    expect(parsePercent('60')).toBe(60);
    expect(parsePercent('0.6')).toBe(60);
    expect(parsePercent(0.6)).toBe(60);
    expect(parsePercent(1)).toBe(100);
    expect(parsePercent('120%')).toBeNull();
    expect(parseDateTime('01/11/2026 08:30')).toBe('2026-11-01T01:30:00.000Z');
    expect(parseDateTime('2026-11-01T08:30:00+07:00')).toBe(
      '2026-11-01T01:30:00.000Z',
    );
    expect(parseDateTime('31/02/2026 08:30')).toBeNull();
    // Decided 07/12/2026: the client file writes "Thời gian đăng ký eKYC" as d/m/yy hh:mm
    expect(parseDateTime('23/9/26 08:11')).toBe('2026-09-23T01:11:00.000Z');
    expect(parseDateTime('23/9/26')).toBe('2026-09-22T17:00:00.000Z');
    expect(parseDateTime('31/2/26 08:11')).toBeNull();
    expect(parseDayMonth('9/5')).toBe('09/05');
    expect(parseDayMonth('29/02')).toBe('29/02');
    expect(parseDayMonth('31/04')).toBeNull();
  });

  it('IMP-5 + IMP-7: blank cells stay absent; lists ignore case; bad cells are refused one by one', () => {
    const fields = ['clientCode', 'name', 'tier', 'phone', 'idUpdated'];
    const ok = parseSuccessRow(
      CLIENTS_SHEET,
      fields,
      ['1', 'Khách', 'vàng', '', 'Có'],
      'clientCode',
    );
    expect(ok.data).toEqual({
      clientCode: '0000000001',
      name: 'Khách',
      tier: 'Vàng',
      idUpdated: true,
    });
    expect(ok.issues).toEqual([
      expect.objectContaining({ code: 'padded_key', severity: 'warning' }),
    ]);
    const bad = parseSuccessRow(
      CLIENTS_SHEET,
      fields,
      ['0000000002', '', 'Đồng', '', 'Hm'],
      'clientCode',
    );
    expect(bad.data).toBeNull();
    expect(bad.key).toBe('0000000002');
    expect(bad.issues.map((issue) => issue.code)).toEqual([
      'required',
      'invalid_list',
      'invalid_yes_no',
    ]);
  });

  it('decided 07/12/2026: a blank policy cell stays blank; a phone Excel stored as a number keeps its 0', () => {
    const fields = [
      'policyNo',
      'holderClientCode',
      'agentCode',
      'holderName',
      'insuredName',
      'status',
      'effectiveDate',
      'maturityDate',
      'premiumFrequency',
      'basePremiumVnd',
    ];
    const policy = parseSuccessRow(
      POLICIES_SHEET,
      fields,
      ['000000101', '0000000001', '00100004', 'Khách', '', '', '', '', '', ''],
      'policyNo',
    );
    expect(policy.issues).toEqual([]);
    expect(policy.data).toEqual({
      policyNo: '000000101',
      holderClientCode: '0000000001',
      agentCode: '00100004',
      holderName: 'Khách',
    });
    // The holder's name and code are still required
    expect(
      parseSuccessRow(
        POLICIES_SHEET,
        fields,
        ['000000101', '', '00100004', '', '', '', '', '', '', ''],
        'policyNo',
      ).issues.map((issue) => issue.code),
    ).toEqual(['required', 'required']);
    const client = parseSuccessRow(
      CLIENTS_SHEET,
      ['clientCode', 'name', 'phone'],
      ['0000000001', 'Khách', 912345678],
      'clientCode',
    );
    expect(client.data).toMatchObject({ phone: '0912345678' });
  });

  it('02_Clients: known gender spellings become the form values; anything else is kept', () => {
    const gender = (text: string) =>
      parseSuccessRow(
        CLIENTS_SHEET,
        ['clientCode', 'name', 'gender'],
        ['0000000001', 'Khách', text],
        'clientCode',
      ).data?.gender;
    for (const text of ['NAM', 'nam', 'Male', 'm'])
      expect(gender(text)).toBe('Nam');
    for (const text of ['Nữ', 'NỮ', 'nu', 'FEMALE', 'f'])
      expect(gender(text)).toBe('Nữ');
    expect(normalizeGender('Khác')).toBe('Khác');
  });

  it('DATA-2: a birth date in the future or before 1900 is refused, as in the client form', () => {
    const dob = (text: string) =>
      parseSuccessRow(
        CLIENTS_SHEET,
        ['clientCode', 'name', 'dob'],
        ['0000000001', 'Khách', text],
        'clientCode',
      );
    expect(dob('12/05/1985').data?.dob).toBe('1985-05-12');
    expect(dob('01/01/1900').data?.dob).toBe('1900-01-01');
    for (const text of ['31/12/1899', '01/01/2999']) {
      const row = dob(text);
      expect(row.data).toBeNull();
      expect(row.issues).toEqual([
        expect.objectContaining({
          code: 'invalid_birth_date',
          value: text,
          severity: 'error',
        }),
      ]);
    }
    expect(dob('31/02/1985').issues[0].code).toBe('invalid_date');
  });
});

describe('planSuccess: 03_Policies', () => {
  it("section 12.2: an agent must exist and be in the uploader's scope; a repeated row is refused", () => {
    const plan = planSuccess(
      input({
        policies: rows(
          policyRow(),
          policyRow(),
          policyRow({ policyNo: '000000002', agentCode: OTHER }),
          policyRow({ policyNo: '000000003', agentCode: UM }),
        ),
      }),
    );
    expect(codes(plan, '03_Policies')).toEqual([
      [3, 'duplicate_key'],
      [4, 'agent_not_found'],
      [5, 'out_of_scope'],
    ]);
    expect(plan.policies.map((item) => item.state.policyNo)).toEqual([
      '000000001',
    ]);
  });

  it("IMP-15: a FC file only touches the FC's own share; other agents stay", () => {
    const existing = existingPolicy(
      [
        { agentCode: UM, splitPercent: 60 },
        { agentCode: FC, splitPercent: 40 },
      ],
      UM,
    );
    const plan = planSuccess(
      input({
        policies: rows(policyRow({ splitPercent: 30 })),
        existingPolicies: new Map([['000000001', existing]]),
      }),
    );
    const { state } = plan.policies[0];
    expect(agentsText(state.agents)).toBe(`${FC}:30;${UM}:60`);
    expect(state.servicingAgentCode).toBe(UM);
    expect(plan.changes).toContainEqual(
      expect.objectContaining({
        field: 'agents',
        oldValue: `${FC}:40;${UM}:60`,
        newValue: `${FC}:30;${UM}:60`,
      }),
    );
  });

  it('IMP-16, decided 06/12/2026: the shares of stored agents the file does not name count towards 100%', () => {
    const existing = existingPolicy(
      [
        { agentCode: UM, splitPercent: 60 },
        { agentCode: FC, splitPercent: 40 },
        { agentCode: FC2, splitPercent: 30, endedAt: new Date('2025-01-01') },
      ],
      UM,
    );
    const plan = planSuccess(
      input({
        policies: rows(policyRow({ splitPercent: 50 })),
        existingPolicies: new Map([['000000001', existing]]),
      }),
    );
    // 50 + UM's 60 goes over 100%; FC2 has left the policy and does not count
    expect(codes(plan, '03_Policies')).toEqual([[2, 'split_total']]);
    expect(plan.policies).toEqual([]);
  });

  it("decided 06/12/2026: an agent's file cannot join a policy other agents hold; one whose agents all left is free", () => {
    const plan = planSuccess(
      input({
        policies: rows(
          policyRow({ policyNo: '000000001' }),
          policyRow({ policyNo: '000000002' }),
          policyRow({ policyNo: '000000003' }),
        ),
        existingPolicies: new Map([
          [
            '000000001',
            {
              ...existingPolicy([{ agentCode: UM, splitPercent: 100 }], UM),
              policyNo: '000000001',
            },
          ],
          [
            '000000002',
            {
              ...existingPolicy([
                { agentCode: UM, endedAt: new Date('2025-01-01') },
              ]),
              policyNo: '000000002',
            },
          ],
        ]),
      }),
    );
    expect(codes(plan, '03_Policies')).toEqual([[2, 'policy_of_other_agent']]);
    expect(plan.policies.map((item) => item.state.policyNo)).toEqual([
      '000000002',
      '000000003',
    ]);
    // The policy whose agent left becomes the uploader's; the old link stays as history
    expect(plan.policies[0].state.currentAgentCodes).toEqual([FC]);
    // A GA file without an agent code still manages the agents of any policy
    const ga = planSuccess(
      input({
        uploader: gaUploader,
        policies: rows(policyRow({ agentCode: FC, splitPercent: 100 })),
        existingPolicies: new Map([
          [
            '000000001',
            existingPolicy([{ agentCode: UM, splitPercent: 100 }], UM),
          ],
        ]),
      }),
    );
    expect(codes(ga, '03_Policies')).toEqual([[2, 'servicing_changed']]);
  });

  it('IMP-16: a GA file must add up to 100%; a single row may leave the split blank', () => {
    const plan = planSuccess(
      input({
        uploader: gaUploader,
        policies: rows(
          policyRow({ policyNo: '000000001', agentCode: FC, splitPercent: 60 }),
          policyRow({
            policyNo: '000000001',
            agentCode: FC2,
            splitPercent: 30,
          }),
          policyRow({ policyNo: '000000002', agentCode: FC }),
          policyRow({ policyNo: '000000003', agentCode: FC }),
          policyRow({ policyNo: '000000003', agentCode: FC2 }),
        ),
      }),
    );
    expect(codes(plan, '03_Policies')).toEqual([
      [2, 'split_total'],
      [3, 'split_total'],
      [5, 'split_total'],
      [6, 'split_total'],
    ]);
    expect(
      plan.policies.map((item) => [
        item.state.policyNo,
        agentsText(item.state.agents),
      ]),
    ).toEqual([['000000002', `${FC}:100`]]);
  });

  it('IMP-16: nobody may go over 100%, not even a FC', () => {
    const plan = planSuccess(
      input({
        uploader: {
          ...fcUploader,
          reach: 'DOWNLINE',
          agentCode: UM,
          scope: new Set([UM, FC]),
        },
        policies: rows(
          policyRow({ agentCode: UM, splitPercent: 70 }),
          policyRow({ agentCode: FC, splitPercent: 40 }),
        ),
      }),
    );
    expect(codes(plan, '03_Policies')).toEqual([
      [2, 'split_total'],
      [3, 'split_total'],
    ]);
  });

  it('IMP-17 + CUS-12: a complete set ends missing agents; the largest share serves, with a warning when it changes', () => {
    const existing = existingPolicy([{ agentCode: UM, splitPercent: 100 }], UM);
    const plan = planSuccess(
      input({
        uploader: gaUploader,
        policies: rows(
          policyRow({ agentCode: FC, splitPercent: 70 }),
          policyRow({ agentCode: FC2, splitPercent: 30 }),
        ),
        existingPolicies: new Map([['000000001', existing]]),
      }),
    );
    const { state } = plan.policies[0];
    expect(
      state.agents.find((agent) => agent.agentCode === UM)?.endedAt,
    ).toEqual(NOW);
    expect(state.currentAgentCodes).toEqual([FC, FC2]);
    expect(state.servicingAgentCode).toBe(FC);
    expect(codes(plan, '03_Policies')).toEqual([[2, 'servicing_changed']]);
    expect(plan.sheets['03_Policies']!.counts).toMatchObject({
      updated: 2,
      warnings: 1,
      rejected: 0,
    });
  });

  it('CUS-12: on a tie the current servicing agent stays; for a new policy the first row wins', () => {
    const existing = existingPolicy(
      [
        { agentCode: FC, splitPercent: 50 },
        { agentCode: FC2, splitPercent: 50 },
      ],
      FC2,
    );
    const tie = planSuccess(
      input({
        uploader: gaUploader,
        policies: rows(
          policyRow({ agentCode: FC, splitPercent: 50 }),
          policyRow({ agentCode: FC2, splitPercent: 50 }),
        ),
        existingPolicies: new Map([['000000001', existing]]),
      }),
    );
    expect(tie.policies[0].state.servicingAgentCode).toBe(FC2);
    const fresh = planSuccess(
      input({
        uploader: gaUploader,
        policies: rows(
          policyRow({ agentCode: FC2, splitPercent: 50 }),
          policyRow({ agentCode: FC, splitPercent: 50 }),
        ),
      }),
    );
    expect(fresh.policies[0].state.servicingAgentCode).toBe(FC2);
  });

  it('IMP-19 + CUS-11: a new holder ends the old link and both clients are worked out again', () => {
    const plan = planSuccess(
      input({
        policies: rows(policyRow({ holderClientCode: '0000000002' })),
        existingPolicies: new Map([
          [
            '000000001',
            existingPolicy([{ agentCode: FC, splitPercent: 100 }], FC),
          ],
        ]),
      }),
    );
    const { clients } = plan.policies[0].state;
    expect(clients).toContainEqual({
      clientCode: '0000000001',
      role: 'PO',
      source: 'POLICY',
      endedAt: NOW,
    });
    expect(clients).toContainEqual({
      clientCode: '0000000002',
      role: 'PO',
      source: 'POLICY',
    });
    expect(plan.touchedClients).toEqual(
      expect.arrayContaining(['0000000001', '0000000002']),
    );
  });

  it('IMP-21: only fields that change are recorded; an unchanged policy is skipped', () => {
    const existing = existingPolicy([{ agentCode: FC, splitPercent: 100 }], FC);
    const same = planSuccess(
      input({
        policies: rows(policyRow({ splitPercent: 100 })),
        existingPolicies: new Map([['000000001', existing]]),
      }),
    );
    expect(same.changes).toEqual([]);
    expect(same.sheets['03_Policies']!.counts.skipped).toBe(1);
    const moved = planSuccess(
      input({
        policies: rows(
          policyRow({ splitPercent: 100, status: 'Mất hiệu lực' }),
        ),
        existingPolicies: new Map([['000000001', existing]]),
      }),
    );
    expect(moved.changes).toEqual([
      {
        entity: 'policy',
        entityKey: '000000001',
        field: 'status',
        oldValue: 'Đang hiệu lực',
        newValue: 'Mất hiệu lực',
      },
    ]);
  });
});

describe('planSuccess: 04, 05 and 02', () => {
  it('section 12.2: a product needs its policy in the file or stored in scope; GA fields are kept (PRD-5)', () => {
    const existing = existingPolicy([{ agentCode: UM, splitPercent: 100 }], UM);
    existing.products = [
      {
        productCode: 'P001',
        insuredCode: '',
        productRole: 'Chính',
        sumAssuredVnd: 1,
        insuredName: 'Bé An',
        termYears: 20,
      },
    ];
    const outside = planSuccess(
      input({
        products: rows({
          policyNo: '000000001',
          productCode: 'P001',
          productRole: 'Chính',
        }),
        existingPolicies: new Map([['000000001', existing]]),
      }),
    );
    expect(codes(outside, '04_Policy_Products')).toEqual([
      [2, 'policy_not_found'],
    ]);

    const plan = planSuccess(
      input({
        uploader: gaUploader,
        products: rows(
          {
            policyNo: '000000001',
            productCode: 'P001',
            productRole: 'Chính',
            sumAssuredVnd: 500_000_000,
          },
          {
            policyNo: '000000001',
            productCode: 'R002',
            productRole: 'Bổ trợ',
            insuredCode: '0000000009',
          },
          {
            policyNo: '000000001',
            productCode: 'R002',
            productRole: 'Bổ trợ',
            insuredCode: '0000000009',
          },
        ),
        existingPolicies: new Map([['000000001', existing]]),
      }),
    );
    const { products, clients } = plan.policies[0].state;
    expect(products[0]).toMatchObject({
      sumAssuredVnd: 500_000_000,
      insuredName: 'Bé An',
      termYears: 20,
    });
    expect(products).toHaveLength(2);
    expect(clients).toContainEqual({
      clientCode: '0000000009',
      role: 'LI',
      source: 'PRODUCT',
    });
    expect(codes(plan, '04_Policy_Products')).toEqual([[4, 'duplicate_key']]);
    expect(plan.sheets['04_Policy_Products']!.counts).toMatchObject({
      inserted: 1,
      updated: 1,
      rejected: 1,
    });
  });

  it('section 12.2: an application of an agent outside scope cannot be overwritten', () => {
    const plan = planSuccess(
      input({
        applications: rows({
          applicationNo: 'A0001',
          agentCode: FC,
          holderName: 'Khách',
          createdDate: '2024-05-10',
          status: 'Đang chờ NB xử lý',
        }),
        existingApplications: new Map([
          ['A0001', { applicationNo: 'A0001', agentCode: UM }],
        ]),
      }),
    );
    expect(codes(plan, '05_Applications')).toEqual([[2, 'owned_by_other']]);
  });

  it("decided 13/12/2026: a staff file never takes a client another agent holds; the GA's file still does", () => {
    const stranger = {
      clientCode: '0000000005',
      name: 'Khách Lạ',
      visibleAgentCodes: [UM],
    };
    const fileRow = {
      clientCode: '0000000005',
      name: 'Khách Lạ',
      dob: '1985-05-12',
    };
    const plan = planSuccess(
      input({
        clients: rows(fileRow),
        existingClients: new Map([['0000000005', stranger]]),
      }),
    );
    expect(codes(plan, '02_Clients')).toEqual([[2, 'client_of_other_agent']]);
    expect(plan.clients).toEqual([]);

    // The uploader's own client, and a client nobody holds, are theirs
    for (const visibleAgentCodes of [[FC], []]) {
      const own = planSuccess(
        input({
          clients: rows(fileRow),
          existingClients: new Map([
            ['0000000005', { ...stranger, visibleAgentCodes }],
          ]),
        }),
      );
      expect(codes(own, '02_Clients')).toEqual([]);
      expect(own.clients[0]).toMatchObject({
        clientCode: '0000000005',
        link: { agentCode: FC, source: 'CLIENTS_SHEET' },
        set: { birthMonth: 5, nameNorm: 'KHACH LA' },
      });
    }

    // Decided 06/12/2026, kept: a tenant-wide file makes the client the uploader's too
    const head = planSuccess(
      input({
        uploader: { ...gaUploader, agentCode: '00100001' },
        clients: rows(fileRow),
        existingClients: new Map([['0000000005', stranger]]),
      }),
    );
    expect(codes(head, '02_Clients')).toEqual([]);
    expect(head.clients[0].link).toEqual({
      agentCode: '00100001',
      source: 'CLIENTS_SHEET',
    });
  });

  it('MAN-2: a birth date gives the birthday (dd/mm) as manual entry does, unless the file has its own', () => {
    const plan = planSuccess(
      input({
        uploader: gaUploader,
        clients: rows<ParsedClientRow>(
          { clientCode: '0000000007', name: 'Khách', dob: '1985-05-12' },
          {
            clientCode: '0000000008',
            name: 'Khách',
            dob: '1985-05-12',
            birthDayMonth: '13/06',
          },
          { clientCode: '0000000009', name: 'Khách' },
        ),
      }),
    );
    expect(plan.clients.map((client) => client.set)).toEqual([
      expect.objectContaining({ birthDayMonth: '12/05', birthMonth: 5 }),
      expect.objectContaining({ birthDayMonth: '13/06', birthMonth: 6 }),
      expect.not.objectContaining({ birthDayMonth: expect.anything() }),
    ]);
  });

  it('decided 06/12/2026: a manager or GA file makes the clients theirs too; a file without an agent code adds no link', () => {
    const manager = planSuccess(
      input({
        uploader: {
          tenantWide: false,
          reach: 'DOWNLINE',
          agentCode: UM,
          scope: new Set([UM, FC]),
        },
        clients: rows({ clientCode: '0000000006', name: 'Khách' }),
      }),
    );
    expect(manager.clients[0].link).toEqual({
      agentCode: UM,
      source: 'CLIENTS_SHEET',
    });
    const marketing = planSuccess(
      input({
        uploader: gaUploader,
        clients: rows({ clientCode: '0000000006', name: 'Khách' }),
      }),
    );
    expect(marketing.clients[0].link).toBeUndefined();
  });

  it('CUS-1: a policy holder without a client row gets a client record from the policy', () => {
    const plan = planSuccess(
      input({
        policies: rows(
          policyRow({
            holderClientCode: '0000000007',
            holderName: 'Trần Thị Mua',
          }),
        ),
      }),
    );
    expect(plan.implicitClients).toEqual([
      { clientCode: '0000000007', name: 'Trần Thị Mua' },
    ]);
  });

  it('section 19.5 + POL-5: a blank insured code in the file is the main insured a hand-entered line names', () => {
    const existing = existingPolicy([{ agentCode: FC, splitPercent: 100 }], FC);
    existing.products = [
      {
        productCode: 'P001',
        insuredCode: '0000000001',
        productRole: 'Chính',
        programCode: 'AN_TAM_SONG_HANH',
        insuredName: 'Nguyễn Văn Khách',
        termYears: 20,
      },
    ];
    const plan = planSuccess(
      input({
        products: rows({
          policyNo: '000000001',
          productCode: 'P001',
          productRole: 'Chính',
          sumAssuredVnd: 600_000_000,
        }),
        existingPolicies: new Map([['000000001', existing]]),
      }),
    );
    expect(plan.policies[0].state.products).toEqual([
      expect.objectContaining({
        productCode: 'P001',
        insuredCode: '0000000001',
        sumAssuredVnd: 600_000_000,
        termYears: 20,
        programCode: 'AN_TAM_SONG_HANH',
      }),
    ]);
  });
});

describe('a sheet of the whole GA, each row its agent (decided 24/12/2026)', () => {
  const byRow = (patch: Partial<SuccessPlanInput>) =>
    planSuccess(
      input({
        byRow: true,
        uploader: {
          tenantWide: false,
          reach: 'TENANT',
          scope: new Set([FC, FC2, UM]),
        },
        ...patch,
      }),
    );
  const client = (clientCode: string): ParsedClientRow => ({
    clientCode,
    name: 'Nguyễn Văn Khách',
  });
  const held = (clientCode: string, agentCode: string) =>
    new Map([
      [clientCode, { clientCode, visibleAgentCodes: [agentCode] }],
    ]) as unknown as SuccessPlanInput['existingClients'];

  it('gives each policy and client to the agent of its row', () => {
    const plan = byRow({
      policies: rows(
        policyRow(),
        policyRow({
          policyNo: '000000002',
          holderClientCode: '0000000002',
          insuredClientCode: undefined,
          agentCode: FC2,
        }),
      ),
      clients: rows(client('0000000001'), client('0000000002')),
    });
    expect(plan.policies.map(({ state }) => state.currentAgentCodes)).toEqual([
      [FC],
      [FC2],
    ]);
    // Through their policy, not a link of their own that would outlive it
    expect(plan.clients.map(({ link }) => link)).toEqual([
      undefined,
      undefined,
    ]);
  });

  const existing = (agents: Parameters<typeof existingPolicy>[0]) =>
    new Map([
      ['000000001', existingPolicy(agents, agents[0].agentCode)],
    ]) as SuccessPlanInput['existingPolicies'];

  it('stops a policy given to another agent until the GA director confirms it', () => {
    const sheet = {
      policies: rows(policyRow({ agentCode: FC2 })),
      clients: rows(client('0000000001')),
      existingPolicies: existing([{ agentCode: FC }]),
      existingClients: held('0000000001', FC),
    };
    const plan = byRow(sheet);
    expect(codes(plan, '03_Policies')).toEqual([[2, 'policy_agent_differs']]);
    expect(codes(plan, '02_Clients')).toEqual([]);
    expect(plan.policies).toEqual([]);
    expect(plan.handovers).toMatchObject([
      { kind: 'POLICY', key: '000000001', from: [FC], to: [FC2], row: 2 },
    ]);

    const handed = byRow({ ...sheet, handovers: plan.handovers });
    expect(codes(handed, '03_Policies')).toEqual([[2, 'servicing_changed']]);
    expect(handed.policies[0].state.currentAgentCodes).toEqual([FC2]);
    expect(handed.released).toContainEqual({
      clientCode: '0000000001',
      agentCodes: [FC],
    });
    // Confirmed for the agent of that day only
    expect(
      byRow({
        ...sheet,
        existingPolicies: existing([{ agentCode: UM }]),
        handovers: plan.handovers,
      }).policies,
    ).toEqual([]);
  });

  it('stops a new policy that brings an agent the client of another', () => {
    const sheet = {
      policies: rows(
        policyRow({
          policyNo: '000000009',
          insuredClientCode: undefined,
          agentCode: FC2,
        }),
      ),
      existingClients: held('0000000001', FC),
    };
    const plan = byRow(sheet);
    expect(codes(plan, '03_Policies')).toEqual([[2, 'client_agent_differs']]);
    expect(plan.handovers).toMatchObject([
      { kind: 'CLIENT', key: '0000000001', from: [FC], to: [FC2] },
    ]);
    const handed = byRow({ ...sheet, handovers: plan.handovers });
    expect(codes(handed, '03_Policies')).toEqual([]);
    // The first agent keeps their own policies, so nothing is taken from them
    expect(handed.released).toEqual([]);
  });

  it('asks once for a policy whose agents changed, joined or left', () => {
    const sheet = (agents: [string, number | undefined][]) => ({
      policies: rows(
        ...agents.map(([agentCode, splitPercent]) =>
          policyRow({ agentCode, splitPercent }),
        ),
      ),
      existingPolicies: existing([
        { agentCode: FC, splitPercent: 60 },
        { agentCode: UM, splitPercent: 40 },
      ]),
      existingClients: held('0000000001', FC),
    });
    for (const [agents, code] of [
      [[[FC, 60], [FC2, 40]], 'policy_agent_differs'],
      [[[FC, 100]], 'policy_agent_left'],
    ] as [[string, number][], string][]) {
      const plan = byRow(sheet(agents));
      expect(codes(plan, '03_Policies').map(([, item]) => item)).toEqual([code]);
      expect(plan.handovers).toHaveLength(1);
      const handed = byRow({ ...sheet(agents), handovers: plan.handovers });
      expect(handed.policies[0].state.currentAgentCodes).toEqual(
        agents.map(([agent]) => agent),
      );
    }
    // An agent the sheet leaves out stays while the shares still make 100%
    const kept = byRow(sheet([[FC, 60]]));
    expect(codes(kept, '03_Policies')).toEqual([]);
    expect(kept.policies[0].state.currentAgentCodes).toEqual([FC, UM]);
  });

  it('IMP-16: shares short of 100% are an error; blank ones are not', () => {
    const shares = (first?: number, second?: number) =>
      codes(
        byRow({
          policies: rows(
            policyRow({ splitPercent: first }),
            policyRow({ agentCode: FC2, splitPercent: second }),
          ),
        }),
        '03_Policies',
      );
    expect(shares(60, 30).map(([, code]) => code)).toEqual([
      'split_incomplete',
      'split_incomplete',
    ]);
    expect(shares(60, 40)).toEqual([]);
    expect(shares()).toEqual([]);
    expect(shares(70, 40).map(([, code]) => code)).toEqual([
      'split_total',
      'split_total',
    ]);
  });
});
