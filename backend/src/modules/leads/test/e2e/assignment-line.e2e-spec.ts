import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { TenantPermissionsService } from '../../../tenants/tenants.api.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const GAD = '00100001';
const BM = '00100002';
const UM = '00100003';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;

/**
 * Open question 4 (decided 14/11/2026): line managers (GAD, BM, UM) reassign leads within their own
 * line with `leads.assign_line`; LEAD-21 to LEAD-23 otherwise unchanged. Decided 04/12/2026: line
 * managers no longer hold it by default, so the director grants it to UM for this file
 * (PUT /permissions) and takes it back at the end.
 */
describe('Lead assignment within a line (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let um: Agent;
  let fc: Agent;
  /** The grants the GA started with, before this file gave UM leads.assign_line. */
  let defaults: Record<string, string[]>;
  let phone = 912_300_000;

  const as = async (key: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent.post(`${API}/auth/sign-in/email`).send({ email: demoEmail(1, key), password: PASSWORD }).expect(200);
    return agent;
  };
  /** A GA lead the head assigns to `agentCode`. */
  const lead = async (agentCode: string) => {
    const { body } = await head
      .post(`${API}/leads`)
      .send({ fullName: `Khách ${phone}`, phone: `0${phone++}`, source: 'Facebook', consent: true })
      .expect(201);
    await head.post(`${API}/leads/assign`).send({ leadIds: [body.id], agentCode }).expect(201);
    return body.id as string;
  };
  const assigneeOf = async (id: string) =>
    (await head.get(`${API}/leads/${id}`).expect(200)).body.lead.assignedAgentCode as string | null;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, um, fc] = await Promise.all([as('head'), as('um'), as('fc')]);
    defaults = (await head.get(`${API}/permissions`).expect(200)).body.grants as Record<string, string[]>;
    await head
      .put(`${API}/permissions`)
      .send({ grants: { ...defaults, UM: [...defaults.UM, 'leads.assign_line'] } })
      .expect(204);
  });

  afterAll(async () => {
    if (defaults) await head.put(`${API}/permissions`).send({ grants: defaults });
    await stopApp(app);
  });

  it('decided 04/12/2026: a line manager holds no leads.assign_line by default, so assigns nothing', async () => {
    expect(defaults.BM).not.toContain('leads.assign_line');
    expect(defaults.UM).not.toContain('leads.assign_line');
    const id = await lead(UM);
    await head.put(`${API}/permissions`).send({ grants: defaults }).expect(204);
    try {
      await um.post(`${API}/leads/assign`).send({ leadIds: [id], agentCode: FC }).expect(403);
      await um.get(`${API}/leads/assignees`).expect(403);
      expect(await assigneeOf(id)).toBe(UM);
    } finally {
      await head
        .put(`${API}/permissions`)
        .send({ grants: { ...defaults, UM: [...defaults.UM, 'leads.assign_line'] } })
        .expect(204);
    }
  });

  it('a UM granted leads.assign_line asks to move a lead of their line to an agent of the line; the director approves it, with the usual history (LEAD-22)', async () => {
    // Changed 15/12/2026: a UM sees the leads of their line again; their assignments still wait for
    // the director (27/11/2026)
    const theirs = await lead(FC);
    const asked = await um.post(`${API}/leads/assign`).send({ leadIds: [theirs], agentCode: UM }).expect(201);
    expect(asked.body).toMatchObject({ assigned: 0, requested: 1 });
    expect(await assigneeOf(theirs)).toBe(FC);
    const id = await lead(UM);
    const res = await um.post(`${API}/leads/assign`).send({ leadIds: [id], agentCode: FC }).expect(201);
    expect(res.body).toMatchObject({ assigned: 0, requested: 1 });
    expect(await assigneeOf(id)).toBe(UM);
    await head.post(`${API}/assignment-requests/${res.body.requestId}/approve`).expect(200);
    expect(await assigneeOf(id)).toBe(FC);
    const { rows } = await ownerDb().query(
      `SELECT action, meta FROM audit_events WHERE entity_id = $1 AND action = 'ASSIGN' ORDER BY id DESC LIMIT 1`,
      [id],
    );
    expect(rows[0].meta).toEqual({ from: UM, to: FC });
  });

  it('only to agents of the line: someone above them is agent_out_of_line', async () => {
    const id = await lead(FC);
    const res = await um.post(`${API}/leads/assign`).send({ leadIds: [id], agentCode: BM }).expect(403);
    expect(res.body.error).toBe('agent_out_of_line');
    expect(await assigneeOf(id)).toBe(FC);
  });

  it('only leads of the line: one held above them, or in the GA pool, looks missing (LEAD-6)', async () => {
    const above = await lead(BM);
    await um.post(`${API}/leads/assign`).send({ leadIds: [above], agentCode: FC }).expect(404);
    const { body: pooled } = await head
      .post(`${API}/leads`)
      .send({ fullName: 'Khách chưa giao', phone: `0${phone++}`, source: 'Facebook', consent: true })
      .expect(201);
    await um.post(`${API}/leads/assign`).send({ leadIds: [pooled.id], agentCode: FC }).expect(404);
  });

  it('a line manager cannot unassign, which would send the lead back to the GA pool', async () => {
    const id = await lead(FC);
    await um.post(`${API}/leads/assign`).send({ leadIds: [id], agentCode: null }).expect(403);
  });

  it('LEAD-9 still holds: a self-sourced lead of a working agent cannot move', async () => {
    const { body } = await fc
      .post(`${API}/leads`)
      .send({ fullName: 'Khách tự khai thác', phone: `0${phone++}`, source: 'Facebook', consent: true })
      .expect(201);
    // Neither the UM above the FC (who sees it again since 15/12/2026) nor the director moves it
    expect((await um.post(`${API}/leads/assign`).send({ leadIds: [body.id], agentCode: UM }).expect(409)).body.error).toBe('own_lead_locked');
    const res = await head.post(`${API}/leads/assign`).send({ leadIds: [body.id], agentCode: UM }).expect(409);
    expect(res.body.error).toBe('own_lead_locked');
  });

  it('LEAD-23: the picker offers only the agents of the line; select-all works for them (LEAD-24)', async () => {
    const picker = (await um.get(`${API}/leads/assignees`).expect(200)).body.items as { agentCode: string }[];
    expect(picker.map((item) => item.agentCode).sort()).toEqual([UM, FC]);
    const all = (await head.get(`${API}/leads/assignees`).expect(200)).body.items as { agentCode: string }[];
    expect(all.map((item) => item.agentCode)).toEqual(expect.arrayContaining([GAD, BM, UM, FC]));
    const { body } = await um.get(`${API}/leads/ids`).expect(200);
    const owners = await ownerDb().query<{ code: string }>(
      `SELECT DISTINCT assigned_agent_code AS code FROM leads WHERE id = ANY($1::uuid[])`,
      [body.ids],
    );
    expect(owners.rows.every((row) => [UM, FC].includes(row.code))).toBe(true);
  });

  it("the lead page offers the action to whoever sees the lead and may assign, not to agents", async () => {
    const id = await lead(FC);
    // Changed 15/12/2026: a line manager opens the leads of their line again
    expect((await um.get(`${API}/leads/${id}`).expect(200)).body.canAssign).toBe(true);
    expect((await head.get(`${API}/leads/${id}`).expect(200)).body.canAssign).toBe(true);
    expect((await fc.get(`${API}/leads/${id}`).expect(200)).body.canAssign).toBe(false);
  });

  it('an agent without the permission cannot assign; a GA head can take it from its UMs (PERM-2)', async () => {
    const id = await lead(FC);
    await fc.post(`${API}/leads/assign`).send({ leadIds: [id], agentCode: FC }).expect(403);
    await fc.get(`${API}/leads/assignees`).expect(403);

    const { grants } = (await head.get(`${API}/permissions`).expect(200)).body as { grants: Record<string, string[]> };
    await head
      .put(`${API}/permissions`)
      .send({ grants: { ...grants, UM: grants.UM.filter((permission) => permission !== 'leads.assign_line') } })
      .expect((res) => expect(res.status).toBeLessThan(300));
    await um.post(`${API}/leads/assign`).send({ leadIds: [id], agentCode: UM }).expect(403);
    await head.put(`${API}/permissions`).send({ grants }).expect((res) => expect(res.status).toBeLessThan(300));
  });

  it('test 11 + PERM-2 (decided 04/12/2026): a GA from before does not get leads.assign_line back for BM and UM', async () => {
    const owner = ownerDb();
    const before = (await owner.query<{ tenant_id: string; grants: Record<string, string[]> }>('SELECT tenant_id, grants FROM tenant_settings')).rows;
    const drop = `UPDATE tenant_settings SET grants = grants
      || jsonb_build_object('BM', (grants -> 'BM') - 'leads.assign_line')
      || jsonb_build_object('UM', (grants -> 'UM') - 'leads.assign_line')`;
    await owner.query(`${drop}, permissions_version = 1`);
    await app.get(TenantPermissionsService).onModuleInit();
    const { rows } = await owner.query<{ grants: Record<string, string[]> }>('SELECT grants FROM tenant_settings');
    for (const { grants } of rows)
      for (const role of ['BM', 'UM']) expect(grants[role]).not.toContain('leads.assign_line');
    // Back to what the file set up, for the tests after this one
    for (const { tenant_id, grants } of before)
      await owner.query('UPDATE tenant_settings SET grants = $2 WHERE tenant_id = $1', [tenant_id, grants]);
  });
});
