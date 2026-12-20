import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { dueDayOf, vietnamDay } from '../../care/care-log.rules.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;

interface Entry {
  id: string;
  type: string;
  result: string | null;
  nextOn: string | null;
  lateDays: number | null;
  note: string;
}

/**
 * Decided 17/12/2026 (owner): "Ghi nhận chăm sóc" replaces the lead's notes. One save writes the
 * care entry, moves the lead's last and next contact, opens the "Liên hệ lại" task of the promised
 * day and lets the result change the lead (rules 7 to 14 of decisions.md).
 */
describe('Lead care log (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let admin: Agent;
  let bm: Agent;
  let um: Agent;
  let fc: Agent;
  let head2: Agent;
  let phone = 930000100;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const newLead = async (name: string) =>
    (
      await head
        .post(`${API}/leads`)
        .send({
          fullName: name,
          phone: `0${(phone += 1)}`,
          source: 'Facebook',
          consent: true,
          assignedAgentCode: FC,
        })
        .expect(201)
    ).body.id as string;
  const care = (agent: Agent, id: string, body: Record<string, unknown>) =>
    agent.post(`${API}/leads/${id}/care`).send(body);
  const detail = async (agent: Agent, id: string) =>
    (await agent.get(`${API}/leads/${id}`).expect(200)).body as {
      lead: {
        stage: string;
        interest: string | null;
        lastContactAt: string | null;
        nextActionAt: string | null;
        assignedAgentCode: string | null;
      };
      interactions: Entry[];
      tasks: { title: string; dueAt: string; status: string; source?: string }[];
    };

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, admin, bm, um, fc, head2] = await Promise.all([
      as('head'),
      as('admin'),
      as('bm'),
      as('um'),
      as('fc'),
      as('head', 2),
    ]);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('one save writes the entry, the last and next contact, and the task of the promised day', async () => {
    const id = await newLead('Khách Chăm Sóc');
    const today = vietnamDay(new Date());
    const { body } = await care(fc, id, {
      kind: 'CALL',
      result: 'TALKED',
      next: 'WEEK_1',
      note: 'Khách hẹn gọi lại sau khi bàn với chồng',
    }).expect(201);
    const promised = dueDayOf('WEEK_1', today);
    expect(body.nextOn).toBe(promised);

    const { lead, interactions, tasks } = await detail(fc, id);
    expect(lead.stage).toBe('CONTACTED');
    expect(lead.lastContactAt).not.toBeNull();
    // Due at 08:00 Vietnam time on the promised day, so the reminder reaches the agent then
    expect(lead.nextActionAt).toBe(new Date(`${promised}T08:00:00+07:00`).toISOString());
    expect(interactions.at(-1)).toMatchObject({
      type: 'CALL',
      result: 'TALKED',
      nextOn: promised,
      lateDays: null,
      note: 'Khách hẹn gọi lại sau khi bàn với chồng',
    });
    expect(tasks.filter((task) => task.status === 'OPEN')).toEqual([
      expect.objectContaining({ dueAt: lead.nextActionAt }),
    ]);

    // Rule 14: the next care before the promised day is on time, and replaces the open task
    await care(fc, id, { kind: 'ZALO', result: 'TALKED', next: 'TOMORROW' }).expect(201);
    const after = await detail(fc, id);
    expect(after.interactions.at(-1)).toMatchObject({ type: 'ZALO', lateDays: 0, note: '' });
    expect(after.tasks.filter((task) => task.status === 'OPEN')).toHaveLength(1);

    const audit = await ownerDb().query(
      `SELECT meta FROM audit_events WHERE entity = 'lead_care' AND entity_id = $1 ORDER BY at`,
      [id],
    );
    expect(audit.rows.map((row: { meta: unknown }) => row.meta)).toEqual([
      { kind: 'CALL', result: 'TALKED' },
      { kind: 'ZALO', result: 'TALKED', lateDays: 0 },
    ]);
  });

  it('decided 17/12/2026: notes and contacts written before the care log stay whole, beside the care entries', async () => {
    const id = await newLead('Khách Có Ghi Chú Cũ');
    await fc.post(`${API}/leads/${id}/notes`).send({ body: 'Ghi chú cũ: khách thích gói giáo dục' }).expect(201);
    await fc.post(`${API}/leads/${id}/activities`).send({ type: 'ZALO', note: 'Đã gửi bảng minh họa', outcome: 'Đã xem' }).expect(201);
    await care(fc, id, { kind: 'CALL', result: 'TALKED', next: 'TOMORROW' }).expect(201);

    for (const reader of [fc, head, um]) {
      const { interactions } = await detail(reader, id);
      expect(interactions).toEqual([
        expect.objectContaining({ type: 'NOTE', note: 'Ghi chú cũ: khách thích gói giáo dục', result: null }),
        expect.objectContaining({ type: 'ZALO', note: 'Đã gửi bảng minh họa', outcome: 'Đã xem', result: null }),
        expect.objectContaining({ type: 'CALL', result: 'TALKED' }),
      ]);
    }
  });

  it('rule 14: a care after the promised day counts the days late', async () => {
    const id = await newLead('Khách Trễ Hẹn');
    await care(fc, id, { kind: 'CALL', result: 'NO_ANSWER', next: 'TODAY' }).expect(201);
    await ownerDb().query(
      `UPDATE leads SET next_action_at = now() - interval '3 days' WHERE id = $1`,
      [id],
    );
    await care(fc, id, { kind: 'CALL', result: 'TALKED', next: 'DAYS_3' }).expect(201);
    expect((await detail(fc, id)).interactions.at(-1)?.lateDays).toBe(3);
  });

  it('rule 11: no answer marks the interest, an appointment moves the stage, a refusal marks it (kept, 20/12/2026)', async () => {
    const id = await newLead('Khách Không Nghe');
    await care(fc, id, { kind: 'CALL', result: 'NO_ANSWER', next: 'TOMORROW' }).expect(201);
    expect((await detail(fc, id)).lead.interest).toBe('NOT_REACHED');

    await care(fc, id, {
      kind: 'MEETING',
      result: 'APPOINTMENT',
      next: 'DAYS_3',
      nextTime: '14:30',
    }).expect(201);
    const met = await detail(fc, id);
    expect(met.lead.stage).toBe('APPOINTMENT');
    expect(met.lead.nextActionAt?.endsWith('07:30:00.000Z')).toBe(true);

    const refused = await newLead('Khách Từ Chối');
    // Rule 12: a refusal needs no next contact
    await care(fc, refused, { kind: 'CALL', result: 'REFUSED' }).expect(201);
    const gone = await detail(head, refused);
    expect(gone.lead.interest).toBe('NOT_INTERESTED');
    // Decided 20/12/2026: only "Chốt xịt" sends a lead back to the pool
    expect(gone.lead.assignedAgentCode).not.toBeNull();
  });

  it('rules 9 and 12: the next contact is required, never in the past; an entry is at most 7 days late', async () => {
    const id = await newLead('Khách Thiếu Hẹn');
    const required = await care(fc, id, { kind: 'CALL', result: 'TALKED' }).expect(400);
    expect(required.body.error).toBe('care_next_required');
    await care(fc, id, { kind: 'CALL', result: 'TALKED', nextOn: '2026-01-01' }).expect(400);
    const old = await care(fc, id, {
      kind: 'CALL',
      result: 'TALKED',
      next: 'TODAY',
      occurredAt: new Date(Date.now() - 8 * 86_400_000).toISOString(),
    }).expect(400);
    expect(old.body.error).toBe('care_too_old');
    await care(fc, id, { kind: 'FAX', result: 'TALKED', next: 'TODAY' }).expect(400);
    await care(fc, id, { kind: 'CALL', result: 'MAYBE', next: 'TODAY' }).expect(400);
  });

  it('rules 7 and 8: the holder and supporters write; managers read; another GA sees nothing', async () => {
    const id = await newLead('Khách Có Người Hỗ Trợ');
    await care(fc, id, { kind: 'CALL', result: 'TALKED', next: 'TODAY' }).expect(201);
    for (const manager of [head, admin, bm, um]) {
      const refused = await care(manager, id, { kind: 'CALL', result: 'TALKED', next: 'TODAY' }).expect(403);
      expect(refused.body.error).toBe('lead_not_yours');
    }
    // The line manager reads the care log of their agent (changed 17/12/2026)
    expect((await detail(um, id)).interactions).toHaveLength(1);
    expect((await detail(head, id)).interactions).toHaveLength(1);

    const bmId = (await connection.collection('users').findOne({ email: demoEmail(1, 'bm') }))!._id as string;
    await head.post(`${API}/leads/${id}/supporters`).send({ userId: bmId }).expect(204);
    await care(bm, id, { kind: 'MEETING', result: 'TALKED', next: 'WEEK_2' }).expect(201);

    // TEN-7
    await care(head2, id, { kind: 'CALL', result: 'TALKED', next: 'TODAY' }).expect(404);
    await head2.get(`${API}/leads/${id}`).expect(404);
  });

  it('rule 10: the author removes a care entry within 15 minutes and edits its note and result within 24 hours', async () => {
    const id = await newLead('Khách Sửa Ghi Nhận');
    const first = (await care(fc, id, { kind: 'CALL', result: 'NO_ANSWER', next: 'TODAY' }).expect(201)).body.id as string;
    await fc
      .patch(`${API}/leads/${id}/notes/${first}`)
      .send({ body: 'Gọi hai lần', result: 'TALKED' })
      .expect(204);
    expect((await detail(fc, id)).interactions[0]).toMatchObject({ result: 'TALKED', note: 'Gọi hai lần' });
    await fc.delete(`${API}/leads/${id}/notes/${first}`).expect(204);

    const second = (await care(fc, id, { kind: 'CALL', result: 'TALKED', next: 'TODAY' }).expect(201)).body.id as string;
    await ownerDb().query(
      `UPDATE interactions SET created_at = now() - interval '20 minutes' WHERE id = $1`,
      [second],
    );
    const kept = await fc.delete(`${API}/leads/${id}/notes/${second}`).expect(403);
    expect(kept.body.error).toBe('note_not_editable');
  });
});
