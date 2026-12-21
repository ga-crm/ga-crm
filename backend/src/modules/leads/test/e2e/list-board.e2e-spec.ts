import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { logContact } from '../../../../../test/support/contact.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;
type Column = {
  stage: string;
  total: number;
  items: { id: string; canWork: boolean; phone: string }[];
};

/** LEAD-19 kanban (slice 3c). Saved filters were dropped 29/11/2026. Note editing: activity-notes. */
describe('Lead board (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let um: Agent;
  let head2: Agent;
  let leadId: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const board = async (agent: Agent, query: Record<string, string> = {}) =>
    (await agent.get(`${API}/leads/board`).query(query).expect(200)).body
      .columns as Column[];
  const history = async (id: string) =>
    (await fc.get(`${API}/leads/${id}`).expect(200)).body.history as {
      field: string;
      oldValue: string | null;
      newValue: string | null;
      note: string | null;
    }[];

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, um, head2] = await Promise.all([
      as('head'),
      as('fc'),
      // Decided 27/11/2026: Admin now plays the one who sees but does not own
      as('admin'),
      as('head', 2),
    ]);
    for (const [index, name] of ['Lead Bảng 1', 'Lead Bảng 2'].entries()) {
      const id = (
        await head
          .post(`${API}/leads`)
          .send({
            fullName: name,
            phone: `093700000${index}`,
            source: 'Facebook',
            consent: true,
            assignedAgentCode: FC,
          })
          .expect(201)
      ).body.id as string;
      leadId ??= id;
    }
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('LEAD-19: the board has a column per stage with totals that match the list', async () => {
    const columns = await board(head);
    expect(columns.map((column) => column.stage)).toEqual([
      'NEW',
      'CONTACTED',
      'APPOINTMENT',
      'MET',
      'PROPOSAL',
      'SUBMITTED',
      'ISSUED',
      'LOST',
    ]);
    const counts = (await head.get(`${API}/leads/counts`).expect(200)).body;
    expect(columns.reduce((sum, column) => sum + column.total, 0)).toBe(
      counts.all,
    );
    // The same filters as the list
    const mine = await board(fc, { q: 'Lead Bảng' });
    expect(mine[0].items.map((item) => item.canWork)).toEqual([true, true]);
    // Admin (leads.manage) moves the cards but sees phones masked (PDP-3, changed 27/11/2026)
    const managed = (await board(um, { q: "Lead Bảng" }))[0].items;
    expect(managed.every((item) => item.canWork)).toBe(true);
    expect(managed[0].phone).toContain('***');
    expect(
      (await board(head2)).reduce((sum, column) => sum + column.total, 0),
    ).toBe(0);
  });

  it('LEAD-19: manual moves keep their rules, and a note goes into the history', async () => {
    await logContact(leadId);
    await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ stage: 'APPOINTMENT', stageNote: 'Khách hẹn thứ Sáu' })
      .expect(200);
    const row = (await history(leadId)).find(
      (item) => item.field === 'stage' && item.newValue === 'APPOINTMENT',
    );
    expect(row?.note).toBe('Khách hẹn thứ Sáu');
    expect(
      (await board(fc, { q: 'Lead Bảng' }))
        .find((column) => column.stage === 'APPOINTMENT')!
        .items.map((item) => item.id),
    ).toEqual([leadId]);

    const won = await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ stage: 'SUBMITTED' })
      .expect(400);
    expect(won.body.error).toBe('application_required');
    // Decided 21/12/2026 (owner): a policy number alone no longer does
    const policyOnly = await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ stage: 'SUBMITTED', policyNo: '700000099' })
      .expect(400);
    expect(policyOnly.body.error).toBe('application_required');
    await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ stage: 'ISSUED' })
      .expect(403);
    const { body } = await fc
      .patch(`${API}/leads/${leadId}`)
      .send({ stage: 'SUBMITTED', applicationNo: 'HS12345' })
      .expect(200);
    expect(body).toMatchObject({ stage: 'SUBMITTED', careStatus: 'WON' });
  });
});
