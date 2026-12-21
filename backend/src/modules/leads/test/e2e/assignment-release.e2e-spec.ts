import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { LeadReleaseService } from '../../assignment/lead-release.service.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const DAY = 86_400_000;
type Agent = ReturnType<typeof request.agent>;

/**
 * Decided 27/11/2026: a lead its agent drops ("Chốt xịt", "Không quan tâm") or leaves without
 * care for the GA's number of days (30 by default) goes back to the GA's pool. The director and
 * Admin see the pool; whoever gets the lead next sees its phone.
 */
describe('Leads go back to the pool (e2e)', () => {
  let app: INestApplication;
  let director: Agent;
  let admin: Agent;
  let fc: Agent;
  let director2: Agent;
  let tenantId: string;
  let phones = 0;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  /** A lead Admin gives the FC, so it is not the FC's own (LEAD-9). */
  const given = async (name: string) => {
    phones += 1;
    return (
      await admin
        .post(`${API}/leads`)
        .send({
          fullName: name,
          phone: `09130000${String(phones).padStart(2, '0')}`,
          source: 'Facebook',
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id as string;
  };
  const pool = async (agent: Agent) =>
    (
      (await agent.get(`${API}/leads`).query({ released: 1 }).expect(200)).body
        .items as { id: string; releaseReason: string }[]
    ).map((item) => item.id);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [director, admin, fc, director2] = await Promise.all([
      as('head'),
      as('admin'),
      as('fc'),
      as('head', 2),
    ]);
    // Decided 10/12/2026: a lost reason comes from the GA's list, which the director keeps
    tenantId = (
      await ownerDb().query<{ tenant_id: string }>(
        'SELECT tenant_id FROM users WHERE email = $1',
        [demoEmail(1, 'fc')],
      )
    ).rows[0].tenant_id;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('"Chốt xịt" sends the lead back: its agent loses it, its open tasks end, the pool shows it', async () => {
    const id = await given('Khách Chốt Xịt');
    const saved = await fc
      .patch(`${API}/leads/${id}`)
      .send({ careStatus: 'DROPPED' })
      .expect(200);
    expect(saved.body.released).toBe(true);
    await fc.get(`${API}/leads/${id}`).expect(404);

    expect(await pool(director)).toContain(id);
    expect(await pool(admin)).toContain(id);
    expect(await pool(fc)).toEqual([]);
    expect(
      (await admin.get(`${API}/leads/counts`).expect(200)).body.released,
    ).toBeGreaterThan(0);

    const detail = (await director.get(`${API}/leads/${id}`).expect(200)).body;
    expect(detail.lead).toMatchObject({
      assignedAgentCode: null,
      releasedFrom: FC,
      releaseReason: 'DROPPED',
    });
    expect(detail.history).toContainEqual(
      expect.objectContaining({ field: 'released', newValue: 'DROPPED' }),
    );
    const { rows } = await ownerDb().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM tasks WHERE lead_id = $1 AND status = 'OPEN'`,
      [id],
    );
    expect(rows[0].n).toBe(0);
  });

  it('decided 20/12/2026: "Không quan tâm" leaves the lead with its agent', async () => {
    const id = await given('Khách Không Quan Tâm');
    const saved = await fc
      .patch(`${API}/leads/${id}`)
      .send({ interest: 'NOT_INTERESTED', careStatus: 'NOT_INTERESTED' })
      .expect(200);
    expect(saved.body.released).toBe(false);
    const lead = (await fc.get(`${API}/leads/${id}`).expect(200)).body.lead;
    expect(lead.assignedAgentCode).toBe(FC);
    expect(lead.releaseReason).toBeNull();
  });

  it('decided 20/12/2026: a lead the FC found themselves stays with them when "Không quan tâm"', async () => {
    const own = (
      await fc
        .post(`${API}/leads`)
        .send({
          fullName: 'Khách Tự Khai Thác',
          phone: '0913000099',
          source: 'Facebook',
        })
        .expect(201)
    ).body.id as string;
    const saved = await fc
      .patch(`${API}/leads/${own}`)
      .send({ careStatus: 'NOT_INTERESTED' })
      .expect(200);
    expect(saved.body.released).toBe(false);
    await fc.get(`${API}/leads/${own}`).expect(200);
  });

  it('decided 20/12/2026: a self-sourced lead marked "Chốt xịt" goes back too, and the GA gives it out', async () => {
    const own = (
      await fc
        .post(`${API}/leads`)
        .send({
          fullName: 'Khách Tự Khai Thác Xịt',
          phone: '0913000098',
          source: 'Facebook',
        })
        .expect(201)
    ).body.id as string;
    const saved = await fc
      .patch(`${API}/leads/${own}`)
      .send({ careStatus: 'DROPPED' })
      .expect(200);
    expect(saved.body.released).toBe(true);
    await fc.get(`${API}/leads/${own}`).expect(404);
    expect(await pool(director)).toContain(own);
    // Back in the pool, LEAD-9 no longer holds it
    await director
      .post(`${API}/leads/assign`)
      .send({ leadIds: [own], agentCode: FC })
      .expect(201);
    expect(
      (await fc.get(`${API}/leads/${own}`).expect(200)).body.lead.careStatus,
    ).toBeNull();
  });

  it('decided 20/12/2026: the morning round sends back every "Chốt xịt" lead still held', async () => {
    const held = await given('Khách Xịt Còn Giữ');
    const caring = await given('Khách Đang Chăm');
    await ownerDb().query(
      `UPDATE leads SET care_status = 'DROPPED', stage = 'LOST' WHERE id = $1`,
      [held],
    );
    const released = await app
      .get(LeadReleaseService)
      .releaseDropped({ tenantId }, new Date());
    expect(released).toContain(held);
    expect(released).not.toContain(caring);
    await fc.get(`${API}/leads/${held}`).expect(404);
    const lead = (await director.get(`${API}/leads/${held}`).expect(200)).body
      .lead;
    expect(lead).toMatchObject({ releaseReason: 'DROPPED' });
    expect(lead.droppedAt).not.toBeNull();
  });

  it('the daily round returns leads left without contact for 30 days, and only those', async () => {
    const idle = await given('Khách Bỏ Quên');
    const recent = await given('Khách Vừa Gọi');
    const now = new Date();
    // Decided 22/12/2026 (owner): 30 days after the 3-day care cadence of a lead with no result yet
    await ownerDb().query(
      'UPDATE leads SET assigned_at = $2, last_contact_at = NULL WHERE id = $1',
      [idle, new Date(now.getTime() - 34 * DAY)],
    );
    await ownerDb().query(
      'UPDATE leads SET assigned_at = $2, last_contact_at = $3 WHERE id = $1',
      [
        recent,
        new Date(now.getTime() - 40 * DAY),
        new Date(now.getTime() - 2 * DAY),
      ],
    );
    const released = await app
      .get(LeadReleaseService)
      .releaseIdle({ tenantId }, now);
    expect(released).toContain(idle);
    expect(released).not.toContain(recent);
    await fc.get(`${API}/leads/${idle}`).expect(404);
    await fc.get(`${API}/leads/${recent}`).expect(200);
    const history = (await director.get(`${API}/leads/${idle}`).expect(200))
      .body.history as { field: string; changedBy: string | null }[];
    expect(
      history.find((item) => item.field === 'released')?.changedBy,
    ).toBeNull();
  });

  it('decided 17/12/2026: the assignee updating the care result restarts the days; others do not', async () => {
    const cared = await given('Khách Vừa Cập Nhật');
    const byDirector = await given('Khách Giám Đốc Sửa');
    const noteOnly = await given('Khách Chỉ Ghi Tiến Độ');
    const reassigned = await given('Khách Vừa Giao Lại');
    const now = new Date();
    const old = new Date(now.getTime() - 40 * DAY);
    await ownerDb().query(
      'UPDATE leads SET assigned_at = $2, last_contact_at = NULL WHERE id = ANY($1)',
      [[cared, byDirector, noteOnly], old],
    );
    // Contacted long ago by someone, then given to the FC two days ago
    await ownerDb().query(
      'UPDATE leads SET assigned_at = $2, last_contact_at = $3 WHERE id = $1',
      [reassigned, new Date(now.getTime() - 2 * DAY), old],
    );
    await fc
      .patch(`${API}/leads/${cared}`)
      .send({ careStatus: 'LOW_POTENTIAL' })
      .expect(200);
    await director
      .patch(`${API}/leads/${byDirector}`)
      .send({ interest: 'LIFE' })
      .expect(200);
    await fc
      .patch(`${API}/leads/${noteOnly}`)
      .send({ description: 'Chưa gọi được' })
      .expect(200);

    const released = await app
      .get(LeadReleaseService)
      .releaseIdle({ tenantId }, now);
    expect(released).not.toContain(cared);
    expect(released).not.toContain(reassigned);
    expect(released).toContain(byDirector);
    expect(released).toContain(noteOnly);
    await fc.get(`${API}/leads/${cared}`).expect(200);
  });

  it('the director gives a pooled lead to someone else, who then sees its phone', async () => {
    const id = await given('Khách Giao Lại');
    await fc
      .patch(`${API}/leads/${id}`)
      .send({ careStatus: 'DROPPED' })
      .expect(200);
    await director
      .post(`${API}/leads/assign`)
      .send({ leadIds: [id], agentCode: FC })
      .expect(201);
    const detail = (await fc.get(`${API}/leads/${id}`).expect(200)).body;
    const back = detail.lead;
    expect(back.phone).not.toContain('***');
    expect(back).toMatchObject({ releasedAt: null, releaseReason: null });
    expect(await pool(director)).not.toContain(id);
    // Decided 20/12/2026 (owner): it starts its care over, and keeps the mark for its title
    expect(back).toMatchObject({
      careStatus: null,
      stage: 'CONTACTED',
      interest: 'UNDETERMINED',
    });
    expect(back.droppedAt).not.toBeNull();
    expect(detail.history).toContainEqual(
      expect.objectContaining({
        field: 'careStatus',
        oldValue: 'DROPPED',
        newValue: null,
      }),
    );
  });

  it('decided 20/12/2026: a lead moved to another agent starts over; a won one keeps its result', async () => {
    const UM = '00100003';
    const id = await given('Khách Chuyển Người');
    await fc
      .patch(`${API}/leads/${id}`)
      .send({ interest: 'LIFE', careStatus: 'NOT_INTERESTED' })
      .expect(200);
    await director
      .post(`${API}/leads/assign`)
      .send({ leadIds: [id], agentCode: UM })
      .expect(201);
    const detail = (await director.get(`${API}/leads/${id}`).expect(200)).body;
    expect(detail.lead).toMatchObject({
      assignedAgentCode: UM,
      interest: 'UNDETERMINED',
      careStatus: null,
      stage: 'CONTACTED',
    });
    expect(detail.history).toContainEqual(
      expect.objectContaining({
        field: 'interest',
        oldValue: 'LIFE',
        newValue: 'UNDETERMINED',
      }),
    );

    const won = await given('Khách Đã Chốt Chuyển');
    await ownerDb().query(
      `UPDATE leads SET care_status = 'WON', interest = 'LIFE' WHERE id = $1`,
      [won],
    );
    await director
      .post(`${API}/leads/assign`)
      .send({ leadIds: [won], agentCode: UM })
      .expect(201);
    expect(
      (await director.get(`${API}/leads/${won}`).expect(200)).body.lead,
    ).toMatchObject({ careStatus: 'WON', interest: 'LIFE' });
  });

  it('TEN-7: another GA sees nothing of the pool', async () => {
    expect(await pool(director2)).toEqual([]);
  });
});
