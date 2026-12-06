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
  let um: Agent;
  let head2: Agent;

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
    [head, um, head2] = await Promise.all([
      as('head'),
      as('um'),
      as('head', 2),
    ]);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('an invited FC with a new code joins the tree under the manager picked, and can own a client', async () => {
    const invited = await invite(head, {
      email: 'fc.tay@test.local',
      name: 'Tư Vấn Nhập Tay',
      roles: ['FC'],
      agentCode: '00100091',
      managerCode: UM,
    }).expect(201);
    expect(invited.body.addedToTree).toBe(true);

    const added = (await tree(head)).find(
      (agent) => agent.agentCode === '00100091',
    );
    expect(added).toMatchObject({
      name: 'Tư Vấn Nhập Tay',
      rank: 'FC',
      managerCode: UM,
      ancestors: expect.arrayContaining([UM, BM]),
    });
    expect(added!.ancestors.at(-1)).toBe(UM);

    // SCOPE-1: the manager's line now holds them
    expect((await tree(um)).map((agent) => agent.agentCode)).toContain(
      '00100091',
    );
    // The users list no longer warns that the code is not on the tree (USER-7)
    const listed = (
      await head.get(`${API}/users`).query({ q: 'fc.tay' }).expect(200)
    ).body.items as { agentName: string | null }[];
    expect(listed[0].agentName).toBe('Tư Vấn Nhập Tay');

    // AGT-9: the client form takes them as the owner
    await head
      .post(`${API}/clients`)
      .send({
        successCode: newClientCode(),
        policyNo: '500000091',
        role: 'PO',
        name: 'Khách Của Tư Vấn Mới',
        agentCode: '00100091',
      })
      .expect(201);

    // AUD-3: the agent's creation is audited with where it came from
    expect(
      await connection.collection('auditEvents').countDocuments({
        entity: 'agent',
        action: 'CREATE',
        entityId: '00100091',
      }),
    ).toBe(1);
  });

  it('an unknown manager, or one of another GA (TEN-7), refuses the whole save', async () => {
    const refused = await invite(head, {
      email: 'sai.quanly@test.local',
      name: 'Sai Quản Lý',
      roles: ['FC'],
      agentCode: '00100095',
      managerCode: '00199999',
    }).expect(400);
    expect(refused.body.error).toBe('manager_not_found');
    // Nothing was written: no account and no agent
    expect(
      await connection
        .collection('users')
        .countDocuments({ email: 'sai.quanly@test.local' }),
    ).toBe(0);
    expect(
      (await tree(head)).some((agent) => agent.agentCode === '00100095'),
    ).toBe(false);

    await invite(head2, {
      email: 'ga2.tay@test.local',
      name: 'Tư Vấn GA Hai',
      roles: ['FC'],
      agentCode: '00200091',
      managerCode: UM,
    }).expect(400);
    // GA-2 does not see GA-1's new agent
    expect(
      (await tree(head2)).some((agent) => agent.agentCode === '00100091'),
    ).toBe(false);
  });
});
