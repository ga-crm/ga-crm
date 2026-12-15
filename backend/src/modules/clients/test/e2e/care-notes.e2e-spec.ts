import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { withClientCode } from '../../../../../test/support/clients.js';
import { connection } from '../../../../../test/support/collections.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const PEER = '00100098';
type Agent = ReturnType<typeof request.agent>;

// The signals run on today's date, so the fixtures are built around it
const TODAY = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const addDays = (days: number) =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
const MONTH = TODAY.slice(5, 7);
const OTHER_MONTH = String(((Number(MONTH) + 5) % 12) + 1).padStart(2, '0');

interface FamilyRow {
  key: string;
  linkId: string | null;
  relation: string | null;
  name: string;
  clientId: string | null;
  isClient: boolean;
  canOpen: boolean;
  birth: {
    day: number | null;
    month: number | null;
    year: number | null;
  } | null;
  leadId: string | null;
  sharedPolicies: { policyNo: string; roles: string[] }[];
}

/** NOTE-1, NOTE-2, NOTE-5: notes and contacts on a client (slice 4c). */
describe('Notes and contacts on a client (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let admin: Agent;
  let um: Agent;
  // Client ids, known once the clients are added
  let HOLDER: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const detail = async (agent: Agent, clientId: string) =>
    (await agent.get(`${API}/clients/${clientId}`).expect(200)).body as {
      family: FamilyRow[];
      coverage: {
        key: string;
        name: string;
        groups: Record<string, number>;
        hasDetail: boolean;
        gaps: string[];
      }[];
      signals: { code: string; values: Record<string, unknown> }[];
      notes: { type: string; note: string; createdBy: string }[];
      userNames: Record<string, string>;
      policies: { products: { group: string }[] }[];
    };
  const add = async (agent: Agent, body: Record<string, unknown>) =>
    (await agent.post(`${API}/clients`).send(withClientCode(body)).expect(201)).body
      .id as string;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, admin, um] = await Promise.all([
      as('head'),
      as('fc'),
      // Decided 04/12/2026: Admin owns every client, as the director does (CUS-6)
      as('admin'),
      // Decided 27/11/2026: a line manager does not see the customers of their line
      as('um'),
      as('head', 2),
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

    const policy = (patch: Record<string, unknown>) => ({
      status: 'Đang hiệu lực',
      effectiveDate: '2024-06-01',
      maturityDate: '2044-06-01',
      premiumFrequency: 'Năm',
      basePremiumVnd: 12_000_000,
      ...patch,
    });
    // Added on the policy as its holder, then the policy is filled in; the holder is its main insured
    HOLDER = await add(fc, {
      policyNo: '600000001',
      role: 'PO',
      name: 'Trần Văn Bố',
      dob: `1980-${MONTH}-05`,
    });
    await fc
      .patch(`${API}/clients/${HOLDER}/policies/600000001`)
      .send(
        policy({
          premiumDueDate: addDays(10),
          maturityDate: addDays(180),
          unpaidPremiumVnd: 2_000_000,
          products: [
            { productCode: 'AN_TAM_SONG_HANH', sumAssuredVnd: 500_000_000 },
            {
              productCode: 'BH_CHAM_SOC_SUC_KHOE',
              sumAssuredVnd: 100_000_000,
              insuredName: 'Trần Bé An',
            },
          ],
        }),
      )
      .expect(204);
    // FAM-5: the insured of this policy is a name only, not a client
    await fc
      .post(`${API}/clients/${HOLDER}/policies`)
      .send({
        policyNo: '600000002',
        ...policy({
          status: 'Mất hiệu lực',
          insuredName: 'NGUYỄN THỊ MẸ',
          products: [
            { productCode: 'AN_TAM_SONG_HANH', sumAssuredVnd: 300_000_000 },
          ],
        }),
      })
      .expect(201);
    // Each on a policy known only by its number: nothing about their cover is known (COV-4)
    await add(fc, {
      policyNo: '600000003',
      role: 'PO',
      name: 'Lê Thị Vợ',
      dob: `1985-${OTHER_MONTH}-04`,
    });
    await add(fc, {
      policyNo: '600000004',
      role: 'PO',
      name: 'Trần Con Lớn',
    });
    await add(head, {
      policyNo: '600000005',
      role: 'PO',
      name: 'Khách Nhánh Khác',
      agentCode: PEER,
    });
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('notes and contacts', () => {
    it('NOTE-1 + NOTE-2 + NOTE-5: the owner writes notes and contacts, never ahead of time; Admin writes and reads too (decided 04/12/2026); a line manager does not see the client', async () => {
      await fc
        .post(`${API}/clients/${HOLDER}/notes`)
        .send({ body: 'Khách muốn tăng quyền lợi' })
        .expect(201);
      await fc
        .post(`${API}/clients/${HOLDER}/activities`)
        .send({ type: 'CALL', note: 'Nhắc phí', outcome: 'Hẹn tuần sau' })
        .expect(201);
      await fc
        .post(`${API}/clients/${HOLDER}/activities`)
        .send({
          type: 'CALL',
          note: 'Tương lai',
          occurredAt: new Date(Date.now() + 86_400_000).toISOString(),
        })
        .expect(400);
      // Admin is held to the same rules as the owner: never ahead of time
      await admin
        .post(`${API}/clients/${HOLDER}/activities`)
        .send({
          type: 'CALL',
          note: 'Tương lai',
          occurredAt: new Date(Date.now() + 86_400_000).toISOString(),
        })
        .expect(400);
      await admin
        .post(`${API}/clients/${HOLDER}/notes`)
        .send({ body: 'Quản trị' })
        .expect(201);
      // Decided 15/12/2026: a line manager reads a client of their line but writes no note on it
      await um
        .post(`${API}/clients/${HOLDER}/notes`)
        .send({ body: 'Quản lý' })
        .expect(403);
      await um.get(`${API}/clients/${HOLDER}`).expect(200);
      const { notes, userNames } = await detail(admin, HOLDER);
      expect(notes.map((note) => [note.type, note.note])).toEqual([
        ['NOTE', 'Quản trị'],
        ['CALL', 'Nhắc phí'],
        ['NOTE', 'Khách muốn tăng quyền lợi'],
      ]);
      expect(Object.keys(userNames)).toContain(notes[0].createdBy);
      expect(
        await connection
          .collection('auditEvents')
          .countDocuments({ entity: 'client_note', 'meta.clientId': HOLDER }),
      ).toBe(3);
    });
  });
});
