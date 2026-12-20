import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const BM = '00100002';
type Agent = ReturnType<typeof request.agent>;
type Row = {
  id: string;
  assignedAgentCode: string | null;
  releaseReason: string | null;
  releasedFrom: string | null;
  releasedFromName: string | null;
};

/**
 * Decided 17/12/2026 (owner): "Lead chưa phân công" holds the leads nobody works, by why: new,
 * dropped ("Chốt xịt"), left without care, not interested, the customer who filled the form again,
 * and those still held by people who have left. "Lead hoạt động" lists only the leads someone holds.
 */
describe('Lead chưa phân công (e2e)', () => {
  let app: INestApplication;
  let director: Agent;
  let admin: Agent;
  let fc: Agent;
  let director2: Agent;
  let phones = 0;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const created = async (name: string, assignedAgentCode?: string) => {
    phones += 1;
    return (
      await admin
        .post(`${API}/leads`)
        .send({
          fullName: name,
          phone: `09140000${String(phones).padStart(2, '0')}`,
          source: 'Facebook',
          ...(assignedAgentCode ? { assignedAgentCode } : {}),
        })
        .expect(201)
    ).body.id as string;
  };
  const list = async (agent: Agent, query: Record<string, string>) =>
    (
      await agent
        .get(`${API}/leads`)
        .query({ pageSize: 50, ...query })
        .expect(200)
    ).body.items as Row[];
  const ids = async (agent: Agent, query: Record<string, string>) =>
    (await list(agent, query)).map((row) => row.id);

  let fresh: string;
  let dropped: string;
  let notInterested: string;
  let again: string;
  let left: string;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [director, admin, fc, director2] = await Promise.all([
      as('head'),
      as('admin'),
      as('fc'),
      as('head', 2),
    ]);
    fresh = await created('Khách Mới Chưa Giao');
    dropped = await created('Khách Bị Chốt Xịt', FC);
    await fc
      .patch(`${API}/leads/${dropped}`)
      .send({ careStatus: 'DROPPED' })
      .expect(200);
    notInterested = await created('Khách Không Quan Tâm', FC);
    // Decided 20/12/2026: "Không quan tâm" no longer releases; the pool keeps those released before
    await ownerDb().query(
      `UPDATE leads SET interest = 'NOT_INTERESTED', assigned_agent_code = NULL,
              released_at = now(), released_from = $2, release_reason = 'NOT_INTERESTED'
        WHERE id = $1`,
      [notInterested, FC],
    );
    // CMP-4: the customer filled a public form again, which leaves a FORM note on the lead
    again = await created('Khách Đăng Ký Lại');
    await ownerDb().query(
      `INSERT INTO interactions (tenant_id, lead_id, type, note, occurred_at, source, created_at)
       SELECT tenant_id, id, 'NOTE', 'Đăng ký lại qua form', now(), 'FORM', now() FROM leads WHERE id = $1`,
      [again],
    );
    // Open question 12e: a lead still held by an agent who stopped working (AGT-7)
    left = await created('Khách Của Người Nghỉ', BM);
    await ownerDb().query(
      `UPDATE agents SET status = 'Ngưng hoạt động'
        WHERE agent_code = $1 AND tenant_id = (SELECT tenant_id FROM leads WHERE id = $2)`,
      [BM, left],
    );
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('decided 17/12/2026: each lead nobody works sits in one group, by why', async () => {
    const newOnes = await ids(director, { pool: 'NEW' });
    expect(newOnes).toContain(fresh);
    expect(newOnes).not.toContain(again);
    expect(await ids(director, { pool: 'REREGISTERED' })).toEqual([again]);

    const droppedRows = await list(admin, { pool: 'DROPPED' });
    expect(droppedRows.map((row) => row.id)).toEqual([dropped]);
    // Who let the lead go is named, so the director knows whom to ask
    expect(droppedRows[0]).toMatchObject({
      assignedAgentCode: null,
      releaseReason: 'DROPPED',
      releasedFrom: FC,
      releasedFromName: expect.any(String),
    });
    expect(await ids(admin, { pool: 'NOT_INTERESTED' })).toEqual([
      notInterested,
    ]);
    expect(await ids(admin, { pool: 'IDLE' })).toEqual([]);
    expect(await ids(admin, { pool: 'DEPARTED' })).toContain(left);
    // Decided 17/12/2026 (owner): "Tất cả" holds every group, the leads of people who left included
    expect(await ids(director, { pool: 'ALL' })).toEqual(
      expect.arrayContaining([fresh, dropped, notInterested, again, left]),
    );
  });

  it('decided 17/12/2026: the counts give each group, and "Lead hoạt động" counts only held leads', async () => {
    const counts = (await director.get(`${API}/leads/counts`).expect(200)).body;
    for (const [pool, n] of Object.entries(
      counts.pool as Record<string, number>,
    ))
      expect((await ids(director, { pool })).length).toBe(n);
    expect(counts.pool).toMatchObject({
      DROPPED: 1,
      NOT_INTERESTED: 1,
      REREGISTERED: 1,
    });
    const { ALL, ...groups } = counts.pool as Record<string, number>;
    expect(ALL).toBe(Object.values(groups).reduce((sum, n) => sum + n, 0));

    const held = await list(director, { held: '1' });
    expect(held.every((row) => row.assignedAgentCode)).toBe(true);
    expect(held.map((row) => row.id)).not.toContain(fresh);
    const total = (
      await director.get(`${API}/leads`).query({ held: '1' }).expect(200)
    ).body.total as number;
    expect(counts.all).toBe(total);
  });

  it('decided 17/12/2026: only who gives leads out opens the pool; a bad group is refused', async () => {
    await fc.get(`${API}/leads`).query({ pool: 'NEW' }).expect(403);
    await fc.get(`${API}/leads/export.xlsx`).query({ pool: 'NEW' }).expect(403);
    expect((await fc.get(`${API}/leads/counts`).expect(200)).body.pool).toEqual(
      {},
    );
    const bad = await director
      .get(`${API}/leads`)
      .query({ pool: 'LOST' })
      .expect(400);
    expect(bad.body.error).toBe('invalid_input');
  });

  it('TEN-7: another GA sees nothing of this pool', async () => {
    const ours = [fresh, dropped, notInterested, again];
    for (const pool of ['NEW', 'DROPPED', 'NOT_INTERESTED', 'REREGISTERED']) {
      const theirs = await ids(director2, { pool });
      expect(theirs.filter((id) => ours.includes(id))).toEqual([]);
    }
  });
});
