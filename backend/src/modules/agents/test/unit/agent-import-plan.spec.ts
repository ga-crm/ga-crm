import type { AgentRank } from '../../shared/agent.constants.js';
import {
  type ExistingAgent,
  type ParsedAgentRow,
  planAgents,
  type UploaderScope,
} from '../../import/agent-import-plan.rules.js';

const STATUS = 'Đang hoạt động';
/** Decided 16/12/2026: the fixtures keep each manager above their agents (SUM > BM > UM > FC). */
const RANKS: Record<string, AgentRank> = {
  '4': 'BM',
  '5': 'UM',
  '8': 'BM',
  '9': 'BM',
};
const rankFor = (code: string): AgentRank => RANKS[code] ?? 'FC';
const row = (
  rowNo: number,
  agentCode: string,
  managerCode: string | null = null,
  patch: Partial<ParsedAgentRow> = {},
) => ({
  rowNo,
  data: {
    agentCode,
    name: `Đại lý ${agentCode}`,
    rank: rankFor(agentCode),
    managerCode,
    ...(managerCode && {
      managerName: `Quản lý ${managerCode}`,
      managerRank: 'BM',
    }),
    status: STATUS,
    startDate: '2024-01-01',
    ...patch,
  } as ParsedAgentRow,
});
const agent = (
  agentCode: string,
  managerCode?: string,
  patch: Partial<ExistingAgent> = {},
): ExistingAgent => ({
  agentCode,
  name: `Đại lý ${agentCode}`,
  rank: rankFor(agentCode),
  status: STATUS,
  startDate: '2024-01-01',
  managerCode,
  ...patch,
});
const tree = (...agents: ExistingAgent[]) =>
  new Map(agents.map((item) => [item.agentCode, item]));
const ADMIN: UploaderScope = { canEditTree: true, downline: new Set() };
const issueCodes = (plan: ReturnType<typeof planAgents>) =>
  plan.issues.map((issue) => issue.code);

describe('planAgents with imports.agent_tree', () => {
  it('AGT-4: creates agents and managers that only appear in the Manager column', () => {
    const plan = planAgents([row(2, '1', '9')], tree(), ADMIN);
    expect(plan.counts).toMatchObject({
      inserted: 2,
      managersCreated: 1,
      rejected: 0,
    });
    expect(plan.writes.find((write) => write.code === '9')?.values).toEqual({
      name: 'Quản lý 9',
      rank: 'BM',
      status: STATUS,
    });
  });

  it('AGT-4: a full row later in the file wins over the Manager column reference', () => {
    const plan = planAgents(
      [row(2, '1', '9'), row(3, '9', null, { name: 'Tên đúng' })],
      tree(),
      ADMIN,
    );
    expect(plan.counts).toMatchObject({ inserted: 2, managersCreated: 0 });
    expect(plan.writes.find((write) => write.code === '9')?.values.name).toBe(
      'Tên đúng',
    );
  });

  it('creates a manager once even when many rows name them', () => {
    const plan = planAgents(
      [row(2, '1', '9'), row(3, '2', '9')],
      tree(),
      ADMIN,
    );
    expect(plan.counts).toMatchObject({ inserted: 3, managersCreated: 1 });
  });

  it('IMP-9: the first row of a key wins', () => {
    const plan = planAgents(
      [
        row(3, '1', null, { name: 'Sau' }),
        row(2, '1', null, { name: 'Trước' }),
      ],
      tree(),
      ADMIN,
    );
    expect(plan.writes[0].values.name).toBe('Trước');
    expect(plan.counts.rejected).toBe(1);
    expect(plan.issues[0]).toMatchObject({
      row: 3,
      code: 'duplicate_key',
      severity: 'error',
    });
  });

  it('IMP-21: records only fields that really changed, and skips rows with no change', () => {
    const plan = planAgents(
      [row(2, '1', '9', { name: 'Tên mới' }), row(3, '2', '9')],
      tree(agent('9'), agent('1', '9'), agent('2', '9')),
      ADMIN,
    );
    expect(plan.counts).toMatchObject({ updated: 1, skipped: 1, inserted: 0 });
    expect(plan.writes[0].changes).toEqual([
      { field: 'name', oldValue: 'Đại lý 1', newValue: 'Tên mới' },
    ]);
    expect(plan.seen).toEqual(['1', '2']);
  });

  it('IMP-5: an absent column keeps the value; a blank cell in a present column clears it', () => {
    const current = agent('1', undefined, {
      phone: '0900000001',
      officeCode: 'HN',
    });
    const plan = planAgents(
      [row(2, '1', null, { officeCode: null })],
      tree(current),
      ADMIN,
    );
    expect(plan.writes[0].cleared).toEqual(['officeCode']);
    expect(plan.writes[0].values).not.toHaveProperty('phone');
    expect(plan.writes[0].changes).toEqual([
      { field: 'officeCode', oldValue: 'HN', newValue: null },
    ]);
  });

  it('AGT-5: a link fixed by hand is kept, with a warning', () => {
    const plan = planAgents(
      [row(2, '1', '8')],
      tree(agent('1', '9', { managerFixed: true }), agent('8'), agent('9')),
      ADMIN,
    );
    expect(issueCodes(plan)).toEqual(['manager_fixed_kept']);
    expect(plan.counts).toMatchObject({ warnings: 1, skipped: 1, updated: 0 });
  });

  it('AGT-5: no warning when the file agrees with the fixed link', () => {
    const plan = planAgents(
      [row(2, '1', '9')],
      tree(agent('1', '9', { managerFixed: true }), agent('9')),
      ADMIN,
    );
    expect(issueCodes(plan)).toEqual([]);
  });

  it('can move an unfixed agent, and clear a manager', () => {
    const plan = planAgents(
      [row(2, '1', '8'), row(3, '2', null)],
      tree(agent('1', '9'), agent('2', '9'), agent('8'), agent('9')),
      ADMIN,
    );
    expect(
      plan.writes.find((write) => write.code === '1')?.values.managerCode,
    ).toBe('8');
    expect(plan.writes.find((write) => write.code === '2')?.cleared).toEqual([
      'managerCode',
    ]);
  });

  it('AGT-3 + decided 16/12/2026: two agents managing each other are refused by rank', () => {
    const plan = planAgents(
      [row(2, '1', '2'), row(3, '2', '1')],
      tree(),
      ADMIN,
    );
    expect(plan.counts.rejected).toBe(2);
    expect(plan.writes).toEqual([]);
    expect(plan.issues.map((issue) => [issue.row, issue.code])).toEqual([
      [2, 'manager_rank_too_low'],
      [3, 'manager_rank_too_low'],
    ]);
  });

  it('AGT-3 + decided 16/12/2026: an agent cannot become the manager of their own manager', () => {
    const plan = planAgents(
      [row(2, '1', '2', { rank: 'UM' })],
      tree(agent('2', '1', { rank: 'BM' })),
      ADMIN,
    );
    expect(issueCodes(plan)).toEqual(['rank_below_reports']);
  });

  it('AGT-3: an old cycle elsewhere on the tree is not reported on an unrelated upload', () => {
    const plan = planAgents(
      [row(2, '5')],
      tree(agent('1', '2'), agent('2', '1'), agent('5')),
      ADMIN,
    );
    expect(plan.issues).toEqual([]);
  });
});

describe('planAgents without imports.agent_tree', () => {
  const um: UploaderScope = {
    canEditTree: false,
    agentCode: '5',
    downline: new Set(['6']),
  };
  const current = tree(
    agent('4'),
    agent('5', '4'),
    agent('6', '5'),
    agent('7', '4'),
  );

  it('AGT-4: updates own and downline rows only, refusing others one row at a time', () => {
    const plan = planAgents(
      [
        row(2, '5', '4', { name: 'Tôi' }),
        row(3, '6', '5', { name: 'Cấp dưới' }),
        row(4, '7', '4', { name: 'Đồng cấp' }),
      ],
      current,
      um,
    );
    expect(plan.counts).toMatchObject({ updated: 2, rejected: 1 });
    expect(plan.issues).toEqual([
      expect.objectContaining({
        row: 4,
        code: 'out_of_scope',
        severity: 'error',
      }),
    ]);
  });

  it('AGT-4: cannot add new agents or managers', () => {
    const plan = planAgents([row(2, '8', '5'), row(3, '6', '99')], current, um);
    expect(plan.counts).toMatchObject({
      inserted: 0,
      rejected: 1,
      managersCreated: 0,
    });
    expect(plan.writes.flatMap((write) => write.code)).not.toContain('99');
  });

  it('AGT-4: cannot change a manager, and is told so', () => {
    const plan = planAgents([row(2, '6', '4')], current, um);
    expect(issueCodes(plan)).toEqual(['manager_change_ignored']);
    expect(plan.counts).toMatchObject({ updated: 0, skipped: 1 });
  });

  it("AGT-4: a first upload may create the uploader's own row, but nobody else's", () => {
    const fc: UploaderScope = {
      canEditTree: false,
      agentCode: '20',
      downline: new Set(),
    };
    const plan = planAgents(
      [row(2, '20', '999'), row(3, '21', '20')],
      tree(),
      fc,
    );
    expect(plan.counts).toMatchObject({
      inserted: 1,
      rejected: 1,
      managersCreated: 0,
    });
    expect(plan.writes[0].values.managerCode).toBe('999');
  });

  it('section 12.2: an uploader without an agent code writes nothing', () => {
    const plan = planAgents([row(2, '5', '4')], current, {
      canEditTree: false,
      downline: new Set(),
    });
    expect(plan.counts.rejected).toBe(1);
  });
});

describe('planAgents and agents removed from the tree (decided 09/12/2026)', () => {
  const removed = (code: string, managerCode?: string) =>
    agent(code, managerCode, { removed: true, status: 'Ngưng hoạt động' });

  it('a row of a removed agent is skipped with a warning and never written', () => {
    const plan = planAgents(
      [row(2, '5', '1')],
      tree(agent('1'), removed('5', '1')),
      ADMIN,
    );
    expect(plan.writes).toEqual([]);
    expect(plan.seen).toEqual([]);
    expect(plan.counts).toMatchObject({ skipped: 1, warnings: 1, inserted: 0 });
    expect(issueCodes(plan)).toEqual(['agent_removed']);
  });

  it('a removed manager is not created again and nobody goes back under them', () => {
    const plan = planAgents(
      [row(2, '7', '5'), row(3, '8', '5')],
      tree(
        agent('1', undefined, { rank: 'SUM' }),
        removed('5', '1'),
        agent('7', '1'),
      ),
      ADMIN,
    );
    expect(plan.counts.managersCreated).toBe(0);
    expect(plan.writes.map((write) => write.code)).toEqual(['8']);
    // An agent already on the tree keeps their manager; a new one starts at the top
    expect(plan.writes[0].values.managerCode).toBeUndefined();
    expect(issueCodes(plan)).toEqual(['manager_removed', 'manager_removed']);
  });
});

describe('planAgents and the GA director at the head of the tree (decided 09/12/2026)', () => {
  const WITH_DIRECTOR: UploaderScope = { ...ADMIN, directorCode: '1' };

  it('an agent on the tree keeps their manager when the row leaves it empty', () => {
    const plan = planAgents(
      [row(2, '5', null, { name: 'Tên mới' })],
      tree(agent('1', undefined, { rank: 'SUM' }), agent('5', '1')),
      WITH_DIRECTOR,
    );
    expect(plan.writes).toHaveLength(1);
    expect(plan.writes[0].values).toEqual({ name: 'Tên mới' });
    expect(issueCodes(plan)).toEqual(['manager_missing_kept']);
  });

  it("the director's own row needs no manager, and keeps none", () => {
    const plan = planAgents(
      [row(2, '1', null, { rank: 'SUM' })],
      tree(agent('1', undefined, { rank: 'SUM' })),
      WITH_DIRECTOR,
    );
    expect(plan.issues).toEqual([]);
  });

  it('without the director on the tree, an empty Manager cell clears it as before', () => {
    const plan = planAgents(
      [row(2, '5')],
      tree(agent('1'), agent('5', '1')),
      ADMIN,
    );
    expect(plan.writes[0].cleared).toEqual(['managerCode']);
    expect(plan.issues).toEqual([]);
  });
});

describe('planAgents keeps the tree in rank order (decided 16/12/2026)', () => {
  const WITH_DIRECTOR: UploaderScope = { ...ADMIN, directorCode: '1' };
  const ga = () =>
    tree(
      agent('1', undefined, { rank: 'SUM' }),
      agent('4', '1'),
      agent('5', '4'),
      agent('6', '5'),
    );

  it('refuses an agent put under a manager of their own level or lower', () => {
    const plan = planAgents(
      [row(2, '6', '5'), row(3, '7', '6'), row(4, '8', '6', { rank: 'SA' })],
      ga(),
      WITH_DIRECTOR,
    );
    expect(issueCodes(plan)).toEqual([
      'manager_rank_too_low',
      'manager_rank_too_low',
    ]);
    expect(plan.issues.map((issue) => issue.column)).toEqual([
      'Quản lý',
      'Quản lý',
    ]);
    expect(plan.writes.map((write) => write.code)).toEqual([]);
  });

  it('lets a level be skipped: an FC right under the SUM, a UM right under the SUM', () => {
    const plan = planAgents(
      [row(2, '7', '1'), row(3, '8', '1', { rank: 'UM' })],
      ga(),
      WITH_DIRECTOR,
    );
    expect(plan.issues).toEqual([]);
    expect(plan.counts.inserted).toBe(2);
  });

  it('checks against the rank the file gives the manager, wherever their row is', () => {
    const plan = planAgents(
      [row(2, '7', '6', { rank: 'FC' }), row(3, '6', '5', { rank: 'UM' })],
      tree(
        agent('1', undefined, { rank: 'SUM' }),
        agent('4', '1'),
        agent('5', '4', { rank: 'BM' }),
        agent('6', '5'),
      ),
      WITH_DIRECTOR,
    );
    expect(plan.issues).toEqual([]);
  });

  it('refuses a rank that would not stay above the agents someone manages', () => {
    const plan = planAgents(
      [row(2, '5', '4', { rank: 'FC' })],
      ga(),
      WITH_DIRECTOR,
    );
    expect(plan.issues).toEqual([
      expect.objectContaining({
        row: 2,
        code: 'rank_below_reports',
        column: 'Tư vấn tài chính',
      }),
    ]);
    expect(plan.writes).toEqual([]);
  });

  it('allows the new rank when the file moves those agents to someone else', () => {
    const plan = planAgents(
      [row(2, '5', '4', { rank: 'FC' }), row(3, '6', '4')],
      ga(),
      WITH_DIRECTOR,
    );
    expect(plan.issues).toEqual([]);
  });

  it('keeps the GA director at SUM, writing the rest of the row', () => {
    const plan = planAgents(
      [row(2, '1', null, { rank: 'BM', name: 'Tên mới' })],
      ga(),
      WITH_DIRECTOR,
    );
    expect(issueCodes(plan)).toEqual(['director_rank_kept']);
    expect(plan.writes[0].values).toEqual({ name: 'Tên mới' });
  });

  it('decided 17/12/2026: an Admin stays AD, and a BM may sit under them', () => {
    const withAdmin = tree(
      agent('1', undefined, { rank: 'SUM' }),
      agent('2', '1', { rank: 'AD' }),
      agent('4', '2'),
    );
    const plan = planAgents(
      [row(2, '2', '1', { rank: 'FC', name: 'Thư Ký' }), row(3, '4', '2')],
      withAdmin,
      WITH_DIRECTOR,
    );
    expect(issueCodes(plan)).toEqual(['admin_rank_kept']);
    expect(plan.writes.map((write) => [write.code, write.values])).toEqual([
      ['2', { name: 'Thư Ký' }],
    ]);
  });

  it('drops the warnings of a row it refuses', () => {
    const plan = planAgents(
      [row(2, '6', null, { rank: 'BM' })],
      ga(),
      WITH_DIRECTOR,
    );
    expect(issueCodes(plan)).toEqual(['manager_rank_too_low']);
    expect(plan.counts).toMatchObject({ warnings: 0, rejected: 1 });
  });
});
