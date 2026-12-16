import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { newClientCode } from '../../../../../test/support/clients.js';
import { connection } from '../../../../../test/support/collections.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const UM = '00100003';
const BM = '00100002';
type Agent = ReturnType<typeof request.agent>;
type TreeItem = {
  agentCode: string;
  name: string;
  rank: string;
  managerCode: string | null;
  ancestors: string[];
  depth: number;
};

/**
 * Decided 26/11/2026: a staff member added by hand (an account with an agent role, ROLE-2) joins
 * the agent tree when the account is saved, so they show in the agent pickers (AGT-9), own
 * clients, and give their manager a line (SCOPE-1). Before, only agents from an 01_Agents file
 * were on the tree.
 */
describe('Accounts added by hand join the agent tree (e2e)', () => {
  let app: INestApplication;
  let head: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const tree = async (agent: Agent) =>
    (await agent.get(`${API}/agents/tree`).expect(200)).body
      .items as TreeItem[];
  const invite = (agent: Agent, body: Record<string, unknown>) =>
    agent.post(`${API}/users/invite`).send(body);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    head = await as('head');
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('the rank follows the highest agent role; a manager is required; the director is never granted', async () => {
    // Decided 27/11/2026: someone is above every new agent, so none starts a branch
    const missing = await invite(head, {
      email: 'khong.quan.ly@test.local',
      name: 'Không Quản Lý',
      roles: ['FC', 'UM'],
      agentCode: '00100092',
    }).expect(400);
    expect(missing.body.error).toBe('manager_required');
    await invite(head, {
      email: 'khong.quan.ly@test.local',
      name: 'Trưởng Nhóm Nhập Tay',
      roles: ['FC', 'UM'],
      agentCode: '00100092',
      managerCode: BM,
    }).expect(201);
    expect(
      (await tree(head)).find((agent) => agent.agentCode === '00100092'),
    ).toMatchObject({ rank: 'UM', managerCode: BM });
    // The GA's one director comes from the platform
    const director = await invite(head, {
      email: 'giam.doc.hai@test.local',
      name: 'Giám Đốc Thứ Hai',
      roles: ['GAD'],
      agentCode: '00100088',
    }).expect(403);
    expect(director.body.error).toBe('director_by_platform');
  });

  it('a code already on the tree is left as it is; the manager field changes nothing', async () => {
    // An agent added on the tree first ("Thêm đại lý"), then their account
    await head
      .post(`${API}/agents`)
      .send({
        agentCode: '00100096',
        name: 'Đại Lý Có Sẵn',
        rank: 'FC',
        status: 'Đang hoạt động',
        startDate: '2026-01-01',
        managerCode: UM,
      })
      .expect(201);
    const invited = await invite(head, {
      email: 'co.san@test.local',
      name: 'Tên Tài Khoản Khác',
      roles: ['UM'],
      agentCode: '00100096',
      managerCode: BM,
    }).expect(201);
    expect(invited.body.addedToTree).toBe(false);
    // Name, rank and manager stay as the tree has them
    expect(
      (await tree(head)).find((agent) => agent.agentCode === '00100096'),
    ).toMatchObject({ name: 'Đại Lý Có Sẵn', rank: 'FC', managerCode: UM });

    // Decided 29/11/2026: Admin sells too, so their code joins the tree under the director; at
    // their own level, AD, since 17/12/2026
    const staff = await invite(head, {
      email: 'nhan.vien@test.local',
      name: 'Nhân Viên Văn Phòng',
      roles: ['ADMIN'],
      agentCode: '00100093',
    }).expect(201);
    expect(staff.body.addedToTree).toBe(true);
    expect(
      (await tree(head)).find((agent) => agent.agentCode === '00100093'),
    ).toMatchObject({ rank: 'AD', managerCode: '00100001' });
  });

  it('the API refuses an end date before the start date, as the agent form does', async () => {
    const early = await head
      .post(`${API}/agents`)
      .send({
        agentCode: '00100085',
        name: 'Đại Lý Ngày Sai',
        rank: 'FC',
        status: 'Đang hoạt động',
        startDate: '2026-01-01',
        endDate: '2025-12-31',
        managerCode: UM,
      })
      .expect(400);
    expect(early.body.error).toBe('end_before_start');

    await head
      .post(`${API}/agents`)
      .send({
        agentCode: '00100085',
        name: 'Đại Lý Ngày Sai',
        rank: 'FC',
        status: 'Đang hoạt động',
        startDate: '2026-01-01',
        managerCode: UM,
      })
      .expect(201);
    // An update is checked against the date the agent keeps
    const edited = await head
      .patch(`${API}/agents/00100085`)
      .send({ endDate: '2025-06-01' })
      .expect(400);
    expect(edited.body.error).toBe('end_before_start');
    await head
      .patch(`${API}/agents/00100085`)
      .send({ startDate: '2025-01-01', endDate: '2025-06-01' })
      .expect(200);
    const later = await head
      .patch(`${API}/agents/00100085`)
      .send({ startDate: '2025-07-01' })
      .expect(400);
    expect(later.body.error).toBe('end_before_start');
  });

  it("decided 13/12/2026: a new code on an account takes its agent's place on the tree", async () => {
    const DIRECTOR = '00100001';
    const id = (
      await invite(head, {
        email: 'sau.nay@test.local',
        name: 'Trưởng Nhóm Sau Này',
        roles: ['ADMIN'],
        // Every account carries a code since 29/11/2026; an Admin joins under the director as AD (17/12/2026)
        agentCode: '00100089',
      }).expect(201)
    ).body.user.id as string;

    // The agent with the old code takes the new one and keeps its place: the tree stays the place
    // to move an agent, so the role and manager sent with it do not move it
    const saved = await head
      .patch(`${API}/users/${id}`)
      .send({ roles: ['UM'], agentCode: '00100094', managerCode: BM })
      .expect(200);
    expect(saved.body).toMatchObject({
      agentCode: '00100094',
      addedToTree: false,
    });
    const agents = await tree(head);
    expect(agents.some((agent) => agent.agentCode === '00100089')).toBe(false);
    expect(
      agents.find((agent) => agent.agentCode === '00100094'),
    ).toMatchObject({ rank: 'AD', managerCode: DIRECTOR });

    // Saving again changes nothing on the tree
    const again = await head
      .patch(`${API}/users/${id}`)
      .send({ name: 'Trưởng Nhóm Đổi Tên', managerCode: UM })
      .expect(200);
    expect(again.body.addedToTree).toBe(false);
    expect(
      (await tree(head)).find((agent) => agent.agentCode === '00100094'),
    ).toMatchObject({ name: 'Trưởng Nhóm Sau Này', managerCode: DIRECTOR });
  });

  it('the direct manager must rank above the account (SUM > BM > UM > FC, SA)', async () => {
    // A UM under another UM, or under an FC, is refused, and nothing is written
    for (const managerCode of [UM, '00100004']) {
      const refused = await invite(head, {
        email: `cap.thap.${managerCode}@test.local`,
        name: 'Trưởng Nhóm Sai Cấp',
        roles: ['UM'],
        agentCode: '00100087',
        managerCode,
      }).expect(400);
      expect(refused.body.error).toBe('manager_rank_too_low');
    }
    expect(
      (await tree(head)).some((agent) => agent.agentCode === '00100087'),
    ).toBe(false);
    // A BM is above a UM
    await invite(head, {
      email: 'cap.dung@test.local',
      name: 'Trưởng Nhóm Đúng Cấp',
      roles: ['UM'],
      agentCode: '00100087',
      managerCode: BM,
    }).expect(201);
  });

  it('a GA created by the Platform Admin has its director at the top of the tree (decided 29/11/2026)', async () => {
    const admin = request.agent(app.getHttpServer());
    await admin
      .post(`${API}/auth/sign-in/email`)
      .send({
        email: process.env.PLATFORM_ADMIN_EMAIL,
        password: process.env.PLATFORM_ADMIN_PASSWORD,
      })
      .expect(200);
    const { body } = await admin
      .post(`${API}/platform/tenants`)
      .send({
        gaCode: 'GA-TREE',
        name: 'GA có cây',
        head: {
          email: 'giamdoc@ga-tree.test.local',
          name: 'Giám Đốc Cây',
          agentCode: '00900001',
        },
      })
      .expect(201);
    const director = request.agent(app.getHttpServer());
    await director
      .post(`${API}/invites/accept`)
      .send({ token: body.inviteUrl.split('/invite/')[1], password: PASSWORD })
      .expect(201);

    expect(await tree(director)).toEqual([
      expect.objectContaining({
        agentCode: '00900001',
        rank: 'SUM',
        managerCode: null,
        depth: 0,
      }),
    ]);
    // The first staff member already has someone above them
    const fc = {
      email: 'fc@ga-tree.test.local',
      name: 'Tư Vấn Cây',
      roles: ['FC'],
      agentCode: '00900002',
    };
    expect((await invite(director, fc).expect(400)).body.error).toBe(
      'manager_required',
    );
    await invite(director, { ...fc, managerCode: '00900001' }).expect(201);
    expect(
      (await tree(director)).find((agent) => agent.agentCode === '00900002'),
    ).toMatchObject({ ancestors: ['00900001'], depth: 1 });
  });

  it('decided 29/11/2026: an Admin with an agent code sits under the director (at AD since 17/12/2026) and sells', async () => {
    const DIRECTOR = '00100001';
    const ADMIN_CODE = '00100095';
    const [account] = (
      await head
        .get(`${API}/users`)
        .query({ q: demoEmail(1, 'admin') })
        .expect(200)
    ).body.items as { id: string }[];
    // The manager sent with it is ignored: an Admin always sits under the director. Their agent
    // takes the new code in place (decided 13/12/2026), so nothing is added
    const saved = await head
      .patch(`${API}/users/${account.id}`)
      .send({ agentCode: ADMIN_CODE, managerCode: UM })
      .expect(200);
    expect(saved.body.addedToTree).toBe(false);
    expect(
      (await tree(head)).find((agent) => agent.agentCode === ADMIN_CODE),
    ).toMatchObject({
      rank: 'AD',
      managerCode: DIRECTOR,
      ancestors: [DIRECTOR],
      depth: 1,
    });

    // Admin adds a client of their own
    const admin = await as('admin');
    const { body } = await admin
      .post(`${API}/clients`)
      .send({
        successCode: newClientCode(),
        policyNo: '500000095',
        role: 'PO',
        name: 'Khách Của Quản Trị',
      })
      .expect(201);
    const stored = await connection
      .collection('clients')
      .findOne({ _id: body.id });
    expect(stored?.ownerAgentCodes).toEqual([ADMIN_CODE]);

    // The director gives Admin a lead, at once
    const lead = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Cho Quản Trị',
          phone: '0912000095',
          source: 'Facebook',
        })
        .expect(201)
    ).body.id as string;
    await head
      .post(`${API}/leads/assign`)
      .send({ leadIds: [lead], agentCode: ADMIN_CODE })
      .expect(201);
    const seen = (await admin.get(`${API}/leads/${lead}`).expect(200)).body
      .lead as { assignedAgentCode: string; phone: string };
    expect(seen.assignedAgentCode).toBe(ADMIN_CODE);
    // Their own customer: Admin sees the phone (decided 27/11/2026)
    expect(seen.phone).toBe('0912000095');
  });
  it('decided 09/12/2026: nobody but the GA director heads the tree; Admin adds agents under themself', async () => {
    const DIRECTOR = '00100001';
    // The Admin's code since the test above (decided 13/12/2026: their agent took it in place)
    const ADMIN = '00100095';
    const add = (agent: Agent, agentCode: string, managerCode?: string) =>
      agent.post(`${API}/agents`).send({
        agentCode,
        name: `Đại Lý ${agentCode}`,
        rank: 'FC',
        status: 'Đang hoạt động',
        startDate: '2026-01-01',
        ...(managerCode !== undefined && { managerCode }),
      });
    const move = (code: string, managerCode: string | null) =>
      head.patch(`${API}/agents/${code}/manager`).send({ managerCode });

    // A new agent needs a manager, and nobody already on the tree is moved to the top
    expect((await add(head, '00100081').expect(400)).body.error).toBe(
      'manager_required',
    );
    expect((await move(UM, null).expect(400)).body.error).toBe(
      'manager_required',
    );
    // The director heads the tree: no manager for them, and their own record still saves
    expect((await move(DIRECTOR, BM).expect(409)).body.error).toBe(
      'director_heads_tree',
    );
    await head
      .patch(`${API}/agents/${DIRECTOR}`)
      .send({ officeCode: 'HN09' })
      .expect(200);
    await move(DIRECTOR, null).expect(200);
    const top = (await head.get(`${API}/agents/tree`).expect(200)).body;
    expect(top.directorCode).toBe(DIRECTOR);
    expect(
      top.items.find((agent: TreeItem) => agent.agentCode === DIRECTOR),
    ).toMatchObject({ managerCode: null, depth: 0 });
    // An FC does not see the director on their tree, so is not told who it is
    const fc = await as('fc');
    expect(
      (await fc.get(`${API}/agents/tree`).expect(200)).body.directorCode,
    ).toBeNull();

    // Admin (agents.edit_tree by default) adds an agent under themself
    const admin = await as('admin');
    const created = await add(admin, '00100082', ADMIN).expect(201);
    expect(created.body).toMatchObject({
      managerCode: ADMIN,
      ancestors: [DIRECTOR, ADMIN],
    });

    // TEN-7: a manager of another GA is unknown, and another GA's agent cannot be moved
    expect(
      (await add(head, '00100083', '00200002').expect(400)).body.error,
    ).toBe('manager_not_found');
    await move('00200004', DIRECTOR).expect(404);
  });

  it('decided 16/12/2026: the tree stays in rank order when agents are added, re-ranked or moved', async () => {
    const DIRECTOR = '00100001';
    const FC = '00100004';
    const add = (agentCode: string, rank: string, managerCode: string) =>
      head.post(`${API}/agents`).send({
        agentCode,
        name: `Đại Lý ${agentCode}`,
        rank,
        status: 'Đang hoạt động',
        startDate: '2026-01-01',
        managerCode,
      });
    const rerank = (code: string, rank: string) =>
      head.patch(`${API}/agents/${code}`).send({ rank });
    const move = (code: string, managerCode: string) =>
      head.patch(`${API}/agents/${code}/manager`).send({ managerCode });

    // Nobody goes under their own level or lower; SA counts as FC
    for (const [code, rank, manager] of [
      ['00100071', 'FC', FC],
      ['00100072', 'SA', FC],
      ['00100073', 'UM', UM],
      ['00100074', 'BM', BM],
    ])
      expect((await add(code, rank, manager).expect(400)).body.error).toBe(
        'manager_rank_too_low',
      );
    // Decided 17/12/2026: AD sits between the director and BM, so a BM may go under the Admin
    // and an AD never under a BM
    expect((await add('00100077', 'AD', BM).expect(400)).body.error).toBe(
      'manager_rank_too_low',
    );
    // The Admin's code since the tests above (decided 13/12/2026)
    await add('00100078', 'BM', '00100095').expect(201);
    // A level may be skipped: a UM right under the director
    await add('00100075', 'UM', DIRECTOR).expect(201);
    await add('00100076', 'FC', '00100075').expect(201);

    // A new rank stays below the manager and above the team
    expect((await rerank('00100075', 'FC').expect(409)).body.error).toBe(
      'rank_below_reports',
    );
    expect((await rerank('00100076', 'UM').expect(400)).body.error).toBe(
      'manager_rank_too_low',
    );
    await rerank('00100075', 'BM').expect(200);
    expect((await rerank(DIRECTOR, 'BM').expect(400)).body.error).toBe(
      'director_rank_sum',
    );

    // Moving: under a lower level is refused, under a higher one allowed
    // An FC of another branch (one below the UM would be a cycle, reported first)
    expect((await move(UM, '00100076').expect(400)).body.error).toBe(
      'manager_rank_too_low',
    );
    expect((await move(UM, FC).expect(409)).body.error).toBe('manager_cycle');
    await move('00100076', '00100075').expect(200);
    const placed = (await tree(head)).find(
      (agent) => agent.agentCode === '00100076',
    );
    expect(placed).toMatchObject({ rank: 'FC', managerCode: '00100075' });
  });
});
