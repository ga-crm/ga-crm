import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
/** A FC in another branch: the demo FC does not see their leads. */
const PEER = '00100095';
type Agent = ReturnType<typeof request.agent>;

/**
 * Chapter 11: seminar members (slice 5b), on the campaigns and leads that management.e2e-spec.ts
 * makes.
 */
describe('Seminar members (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let marketing: Agent;
  let fc: Agent;
  let seminarId: string;
  let adsId: string;
  const leadIds: string[] = [];

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const detail = async (agent: Agent, id: string) =>
    (await agent.get(`${API}/campaigns/${id}`).expect(200)).body;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, marketing, fc] = await Promise.all([
      as('head'),
      as('admin'),
      as('fc'),
    ]);
    await head
      .post(`${API}/agents`)
      .send({
        agentCode: PEER,
        name: 'FC Nhánh Khác',
        rank: 'FC',
        status: 'Đang hoạt động',
        startDate: '2024-01-01',
        managerCode: '00100002',
      })
      .expect(201);
    // The seminar, the ads campaign and the three leads of management.e2e-spec.ts
    seminarId = (
      await marketing
        .post(`${API}/campaigns`)
        .send({
          name: 'Hội thảo hưu trí',
          type: 'SEMINAR',
          budgetVnd: 9_000_000,
          startDate: '2026-12-01',
          endDate: '2026-12-31',
          eventAt: '2026-11-01T02:00:00.000Z',
          location: 'Khách sạn A, Quận 1',
        })
        .expect(201)
    ).body.id;
    adsId = (
      await head
        .post(`${API}/campaigns`)
        .send({ name: 'Quảng cáo Facebook', type: 'ADS', channel: 'Facebook' })
        .expect(201)
    ).body.id;
    for (const [name, agentCode, phone] of [
      ['Lead Một', FC, '0911000001'],
      ['Lead Hai', FC, '0911000002'],
      ['Lead Ba', PEER, '0911000003'],
    ])
      leadIds.push(
        (
          await marketing
            .post(`${API}/leads`)
            .send({
              fullName: name,
              phone,
              source: 'Facebook',
              consent: true,
              campaignId: seminarId,
              assignedAgentCode: agentCode,
            })
            .expect(201)
        ).body.id,
      );
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('CMP-2: seminar members; ATTENDED writes one SEMINAR contact; the FC marks only their own leads', async () => {
    expect(
      (
        await marketing
          .post(`${API}/campaigns/${adsId}/members`)
          .send({ leadIds: [leadIds[0]], status: 'INVITED' })
          .expect(409)
      ).body.error,
    ).toBe('campaign_not_seminar');
    await fc
      .post(`${API}/campaigns/${seminarId}/members`)
      .send({ leadIds: [leadIds[0]], status: 'INVITED' })
      .expect(403);
    const { body } = await marketing
      .post(`${API}/campaigns/${seminarId}/members`)
      .send({ leadIds, status: 'INVITED' })
      .expect(200);
    expect(body).toEqual({ added: 3 });

    const members = (await detail(fc, seminarId)).members as {
      leadId: string;
      status: string;
      canUpdate: boolean;
    }[];
    // The FC sees the people of their own leads only
    expect(members.map((member) => member.leadId).sort()).toEqual(
      leadIds.slice(0, 2).sort(),
    );
    expect(members.every((member) => member.canUpdate)).toBe(true);

    for (let time = 0; time < 2; time++)
      await fc
        .patch(`${API}/campaigns/${seminarId}/members/${leadIds[0]}`)
        .send({ status: 'ATTENDED' })
        .expect(204);
    const contacts = await connection
      .collection('interactions')
      .find({ type: 'SEMINAR' })
      .toArray();
    expect(contacts).toHaveLength(1);
    expect(contacts[0]).toMatchObject({
      agentCode: FC,
      note: 'Tham dự hội thảo Hội thảo hưu trí',
      occurredAt: new Date('2026-11-01T02:00:00.000Z'),
    });
    const lead = (await fc.get(`${API}/leads/${leadIds[0]}`).expect(200)).body;
    expect(
      lead.interactions.map((item: { type: string }) => item.type),
    ).toContain('SEMINAR');

    await fc
      .patch(`${API}/campaigns/${seminarId}/members/${leadIds[2]}`)
      .send({ status: 'ATTENDED' })
      .expect(404);
    await marketing
      .patch(`${API}/campaigns/${seminarId}/members/${leadIds[2]}`)
      .send({ status: 'NO_SHOW' })
      .expect(204);
  });
});
