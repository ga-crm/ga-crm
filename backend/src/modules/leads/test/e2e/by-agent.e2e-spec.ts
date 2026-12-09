import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const UM = '00100003';
type Agent = ReturnType<typeof request.agent>;
type Row = {
  agentCode: string | null;
  name: string | null;
  rank: string | null;
  working: boolean;
  total: number;
  stages: Record<string, number>;
  overdue: number;
  unseen: number;
  newThisMonth: number;
  potential: number;
  contacted: number;
  reported: number;
};

/** Decided 09/12/2026 (owner): the lead list's overview by agent, for lead managers only. */
describe('Lead overview by agent (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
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
  const overview = async (agent: Agent) =>
    (await agent.get(`${API}/leads/by-agent`).expect(200)).body.items as Row[];

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, um, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('um'),
      as('head', 2),
    ]);
    const leads = [
      {
        fullName: 'Lead Tổng quan 1',
        phone: '0937100001',
        assignedAgentCode: FC,
      },
      {
        fullName: 'Lead Tổng quan 2',
        phone: '0937100002',
        assignedAgentCode: FC,
      },
      { fullName: 'Lead Tổng quan 3', phone: '0937100003' },
    ];
    const ids: string[] = [];
    for (const lead of leads)
      ids.push(
        (
          await head
            .post(`${API}/leads`)
            .send({ ...lead, source: 'Facebook', consent: true })
            .expect(201)
        ).body.id,
      );
    // The FC classifies their first lead as interested in life insurance: contacted and reported
    await fc.patch(`${API}/leads/${ids[0]}`).send({ interest: 'LIFE' }).expect(200);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('counts each agent’s leads by stage, with unassigned leads first, and adds up to the list', async () => {
    const items = await overview(head);
    expect(items[0].agentCode).toBeNull();
    expect(items[0].total).toBeGreaterThanOrEqual(1);
    const fcRow = items.find((item) => item.agentCode === FC)!;
    expect(fcRow).toMatchObject({ rank: 'FC', working: true });
    expect(fcRow.total).toBeGreaterThanOrEqual(2);
    // The second lead is still new and the FC has not opened it; the first one they classified
    expect(fcRow.stages.NEW).toBeGreaterThanOrEqual(1);
    expect(fcRow.unseen).toBeGreaterThanOrEqual(1);
    for (const item of items)
      expect(
        Object.values(item.stages).reduce((sum, count) => sum + count, 0),
      ).toBe(item.total);
    const counts = (await head.get(`${API}/leads/counts`).expect(200)).body;
    expect(items.reduce((sum, item) => sum + item.total, 0)).toBe(counts.all);
    // A working agent with no lead still has a row
    expect(items.some((item) => item.agentCode === UM)).toBe(true);
  });

  it('counts leads new this month, potential, contacted and reported (decided 10/12/2026)', async () => {
    const before = (await overview(head)).find((item) => item.agentCode === FC)!;
    const id = (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: 'Lead Tổng quan 4',
          phone: '0937100004',
          assignedAgentCode: FC,
          source: 'Facebook',
          consent: true,
        })
        .expect(201)
    ).body.id;
    const added = (await overview(head)).find((item) => item.agentCode === FC)!;
    // Received today, so this month; not contacted or reported yet
    expect(added.newThisMonth).toBe(before.newThisMonth + 1);
    expect(added.contacted).toBe(before.contacted);
    expect(added.reported).toBe(before.reported);
    expect(added.potential).toBe(before.potential);
    // A progress note is a report, not a contact
    await fc
      .patch(`${API}/leads/${id}`)
      .send({ progressNote: 'Đã gửi bảng minh họa' })
      .expect(200);
    const noted = (await overview(head)).find((item) => item.agentCode === FC)!;
    expect(noted.reported).toBe(before.reported + 1);
    // Interested in life insurance (an opportunity value): potential and contacted
    await fc.patch(`${API}/leads/${id}`).send({ interest: 'LIFE' }).expect(200);
    const after = (await overview(head)).find((item) => item.agentCode === FC)!;
    expect(after.potential).toBe(before.potential + 1);
    expect(after.contacted).toBe(before.contacted + 1);
    expect(after.reported).toBe(before.reported + 1);
    for (const item of [after, ...(await overview(head))]) {
      expect(item.contacted).toBeLessThanOrEqual(item.total);
      expect(item.reported).toBeLessThanOrEqual(item.total);
      expect(item.potential).toBeLessThanOrEqual(item.total);
    }
  });

  it('LEAD-6: only lead managers get it; an agent and a line manager are refused', async () => {
    await fc.get(`${API}/leads/by-agent`).expect(403);
    await um.get(`${API}/leads/by-agent`).expect(403);
  });

  it('TEN-7: GA-2 sees none of GA-1’s agents or leads', async () => {
    const items = await overview(head2);
    expect(
      items.some((item) => item.agentCode === FC || item.agentCode === UM),
    ).toBe(false);
    expect(items.some((item) => item.agentCode?.startsWith('001'))).toBe(false);
  });
});
