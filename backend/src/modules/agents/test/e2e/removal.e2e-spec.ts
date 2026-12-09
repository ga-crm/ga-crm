import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { withClientCode } from '../../../../../test/support/clients.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const HEAD = '00100001';
const BM = '00100002';
const UM = '00100003';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;

/**
 * Decided 09/12/2026 (owner): removing an agent from the tree. Their leads, clients, policies and
 * open tasks go to the GA director so nothing is lost, their team moves up under their manager,
 * their account is disabled, and the agent row stays hidden for history (AGT-1, DATA-8). A file or
 * a form never brings the code back.
 */
describe('Removing an agent from the tree (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let leadId: string;
  let clientId: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const tenantOf = async (ga: number) =>
    (
      await ownerDb().query<{ id: string }>(
        `SELECT tenant_id AS id FROM users WHERE email = $1`,
        [demoEmail(ga, 'head')],
      )
    ).rows[0].id;
  const one = async <T>(sql: string, params: unknown[]) =>
    (await ownerDb().query(sql, params)).rows[0] as T;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    head = await as('head');
    leadId = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Của Trưởng Nhóm',
          phone: '0912000301',
          source: 'Facebook',
          consent: true,
          assignedAgentCode: UM,
        })
        .expect(201)
    ).body.id as string;
    clientId = (
      await head
        .post(`${API}/clients`)
        .send(
          withClientCode({
            policyNo: '710000301',
            role: 'PO',
            name: 'Khách Của Trưởng Nhóm',
            agentCode: UM,
          }),
        )
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('shows what would move before anything is removed', async () => {
    const { body } = await head.get(`${API}/agents/${UM}/removal`).expect(200);
    expect(body).toMatchObject({
      director: { agentCode: HEAD },
      manager: { agentCode: BM },
      reports: 1,
    });
    expect(body.counts.leads).toBeGreaterThanOrEqual(1);
    expect(body.counts.clients).toBeGreaterThanOrEqual(1);
    expect(body.counts.policies).toBeGreaterThanOrEqual(1);
    expect(body.counts.accounts).toBe(1);
  });

  it('needs agents.edit_tree, and never removes oneself or the GA director', async () => {
    const fc = await as('fc');
    await fc.delete(`${API}/agents/${UM}`).expect(403);
    expect(
      (await head.delete(`${API}/agents/${HEAD}`).expect(409)).body.error,
    ).toBe('cannot_remove_self');
    const admin = await as('admin');
    expect(
      (await admin.delete(`${API}/agents/${HEAD}`).expect(409)).body.error,
    ).toBe('agent_is_director');
  });

  it('TEN-7: GA-2 cannot remove an agent of GA-1', async () => {
    const otherHead = await as('head', 2);
    await otherHead.delete(`${API}/agents/${FC}`).expect(404);
    await otherHead.get(`${API}/agents/${FC}/removal`).expect(404);
  });

  it('moves the customers to the director, the team up, and disables the account', async () => {
    const { body } = await head.delete(`${API}/agents/${UM}`).expect(200);
    expect(body.reports).toBe(1);
    expect(body.counts.leads).toBeGreaterThanOrEqual(1);
    const tenantId = await tenantOf(1);

    // The lead, with its history and an audit event
    expect(
      await one<{ code: string }>(
        `SELECT assigned_agent_code AS code FROM leads WHERE id = $1`,
        [leadId],
      ),
    ).toEqual({ code: HEAD });
    expect(
      await one<{ count: number }>(
        `SELECT count(*)::int AS count FROM lead_history
          WHERE lead_id = $1 AND field = 'assignee' AND old_value = $2 AND new_value = $3`,
        [leadId, UM, HEAD],
      ),
    ).toEqual({ count: 1 });

    // The client and its policy (CUS-4)
    const client = await one<{
      visible: string[];
      links: { agentCode: string }[];
    }>(
      `SELECT visible_agent_codes AS visible, agent_links AS links FROM clients WHERE id = $1`,
      [clientId],
    );
    expect(client.visible).toContain(HEAD);
    expect(client.visible).not.toContain(UM);
    expect(client.links.map((link) => link.agentCode)).not.toContain(UM);
    const policy = await one<{
      codes: string[];
      agents: { agentCode: string }[];
    }>(
      `SELECT current_agent_codes AS codes, agents FROM policies
        WHERE tenant_id = $1 AND policy_no = '710000301'`,
      [tenantId],
    );
    expect(policy.codes).toEqual([HEAD]);
    expect(policy.agents.map((agent) => agent.agentCode)).toEqual([HEAD]);

    // AGT-5: the team went up under the removed agent's manager
    const items = (await head.get(`${API}/agents/tree`).expect(200)).body
      .items as { agentCode: string; ancestors: string[] }[];
    expect(items.map((item) => item.agentCode)).not.toContain(UM);
    expect(items.find((item) => item.agentCode === FC)?.ancestors).toEqual([
      HEAD,
      BM,
    ]);
    await head.get(`${API}/agents/${UM}`).expect(404);

    // The record stays, stopped, for history
    expect(
      await one<{ status: string; removed: boolean }>(
        `SELECT status, removed_at IS NOT NULL AS removed FROM agents
          WHERE tenant_id = $1 AND agent_code = $2`,
        [tenantId, UM],
      ),
    ).toEqual({ status: 'Ngưng hoạt động', removed: true });

    // The account is disabled and signed out
    expect(
      await one<{ status: string }>(
        `SELECT status FROM users WHERE email = $1`,
        [demoEmail(1, 'um')],
      ),
    ).toEqual({ status: 'DISABLED' });
    await request(app.getHttpServer())
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(1, 'um'), password: PASSWORD })
      .expect(401);

    // AUD-3: audited in the same transaction
    expect(
      await one<{ count: number }>(
        `SELECT count(*)::int AS count FROM audit_events
          WHERE tenant_id = $1 AND action = 'DELETE' AND entity = 'agent' AND entity_id = $2`,
        [tenantId, UM],
      ),
    ).toEqual({ count: 1 });

    // Removing again finds nothing
    await head.delete(`${API}/agents/${UM}`).expect(404);
  });

  it('never gives anything to a removed agent, nor their code to anyone', async () => {
    const assign = await head
      .post(`${API}/leads`)
      .send({
        fullName: 'Lead Mới',
        phone: '0912000302',
        source: 'Facebook',
        consent: true,
        assignedAgentCode: UM,
      })
      .expect(400);
    expect(assign.body.error).toBe('agent_not_found');
    const invite = await head
      .post(`${API}/users/invite`)
      .send({
        email: 'ma.cu@test.local',
        name: 'Người Dùng Mã Cũ',
        roles: ['FC'],
        agentCode: UM,
        managerCode: BM,
      })
      .expect(409);
    expect(invite.body.error).toBe('agent_removed');
    const create = await head
      .post(`${API}/agents`)
      .send({
        agentCode: UM,
        name: 'Tạo Lại',
        rank: 'FC',
        status: 'Đang hoạt động',
        startDate: '2024-01-01',
        managerCode: BM,
      })
      .expect(409);
    expect(create.body.error).toBe('agent_removed');
  });
});
