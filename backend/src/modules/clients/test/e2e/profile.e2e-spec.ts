import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import {
  clientIdOf,
  withClientCode,
} from '../../../../../test/support/clients.js';
import {
  demoEmail,
  seedDemoData,
  withoutAgentCode,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
const UM = '00100003';
const PEER = '00100097';
type Agent = ReturnType<typeof request.agent>;

const policyBody = (policyNo: string, patch: Record<string, unknown> = {}) => ({
  policyNo,
  status: 'Đang hiệu lực',
  effectiveDate: '2024-06-01',
  maturityDate: '2044-06-01',
  premiumFrequency: 'Năm',
  basePremiumVnd: 12_000_000,
  premiumDueDate: '2099-06-01',
  products: [
    {
      productCode: 'AN_TAM_SONG_HANH',
      sumAssuredVnd: 500_000_000,
      termYears: 20,
    },
  ],
  ...patch,
});

/** Sections 10.5-10.7: clients and policies entered by hand (slice 4b). */
describe('Clients and policies entered by hand (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let admin: Agent;
  let fc: Agent;
  let um: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const create = (agent: Agent, body: Record<string, unknown>) =>
    agent.post(`${API}/clients`).send(withClientCode(body));
  /** Adds a client on a policy (decided 25/11/2026) and returns their id. */
  const add = async (
    agent: Agent,
    policyNo: string,
    role: 'PO' | 'LI' | 'BEN',
    body: Record<string, unknown>,
  ) =>
    (await create(agent, { policyNo, role, ...body }).expect(201)).body
      .id as string;
  const stored = (id: string) =>
    connection.collection('clients').findOne({ _id: id });
  const { policyNo: _none, ...policyFields } = policyBody('x');
  // The clients the tests below add, by name
  const ids: Record<string, string> = {};
  // GA-1's policy: the same number may also be GA-2's own (TEN-7)
  let ga1 = '';
  const policyOf = (policyNo: string) =>
    connection.collection('policies').findOne({ policyNo, tenantId: ga1 });

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, admin, fc, um] = await Promise.all(
      ['head', 'admin', 'fc', 'um'].map((key) => as(key)),
    );
    ga1 = (await connection
      .collection('users')
      .findOne({ email: demoEmail(1, 'head') }))!.tenantId as string;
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
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('adding a client on a policy (decided 25/11/2026)', () => {
    it('POL-2: the policy number is exactly 9 digits; the old `clientCode` field is gone', async () => {
      for (const policyNo of ['12345678', '1234567890', '12345678A']) {
        const { body } = await create(fc, {
          policyNo,
          role: 'PO',
          name: 'Sai Số',
        }).expect(400);
        expect(body).toEqual({
          error: 'invalid_policy_no',
          issues: [{ path: 'policyNo', message: 'invalid_policy_no' }],
        });
      }
      await create(fc, {
        policyNo: '500000009',
        role: 'PO',
        name: 'Mã Cũ',
        clientCode: '5000000009',
      }).expect(400);
    });

    it('MAN-3 + MAN-7: a FC adds a client on a new number, which starts a policy holding only that number; the phone is masked in the audit', async () => {
      ids.holder = await add(fc, '500000001', 'PO', {
        name: 'Phạm Thị Tay',
        successCode: '5000000001',
        phone: '+84 912 345 678',
        dob: '1990-02-01',
        gender: 'Nữ',
        tier: 'Bạc',
        idUpdated: true,
      });
      const client = await stored(ids.holder);
      expect(client).toMatchObject({
        origin: 'MANUAL',
        phone: '0912345678',
        birthDayMonth: '01/02',
        birthMonth: 2,
        ownerAgentCodes: [FC],
      });
      // Decided 07/12/2026: the client code identifies the client, as typed
      expect(client?.successCode).toBe('5000000001');
      expect(
        client?.agentLinks
          .map((link: { source: string }) => link.source)
          .sort(),
      ).toEqual(['MANUAL', 'POLICY_HOLDER']);
      const policy = await policyOf('500000001');
      expect(policy).toMatchObject({
        origin: 'MANUAL',
        holderClientId: ids.holder,
        holderName: 'Phạm Thị Tay',
        servicingAgentCode: FC,
        agents: [
          expect.objectContaining({
            agentCode: FC,
            splitPercent: 100,
            isServicing: true,
          }),
        ],
        clients: [{ clientId: ids.holder, role: 'PO', source: 'POLICY' }],
      });
      // Everything but the number comes later, or from Success
      expect(policy?.status).toBeUndefined();
      expect(policy?.effectiveDate).toBeUndefined();
      const audit = await connection.collection('auditEvents').findOne({
        entity: 'client',
        entityId: ids.holder,
        action: 'CREATE',
      });
      expect(audit?.meta).toMatchObject({
        agentCode: FC,
        phone: '**********',
        policyNo: '500000001',
        role: 'PO',
      });
      // Decided 27/11/2026: there is no age band any more
      await create(fc, {
        policyNo: '500000002',
        role: 'PO',
        name: 'Có Nhóm Tuổi',
        ageBand: '40-49',
      }).expect(400);
      ids.second = await add(fc, '500000002', 'PO', {
        name: 'Có Nhóm Tuổi',
        dob: '1990-02-01',
      });
      expect(await stored(ids.second)).not.toHaveProperty('ageBand');
      const { body } = await fc.get(`${API}/clients/${ids.holder}`).expect(200);
      expect(body.client).toMatchObject({
        id: ids.holder,
        manual: true,
        phone: '0912345678',
      });
      expect(body.canEdit).toBe(true);
      // No response carries a client code
      expect(JSON.stringify(body)).not.toMatch(/clientCode/);
    });

    it('a family shares one policy number: holder, insured and beneficiary; the number lists them all', async () => {
      ids.mother = await add(fc, '500000001', 'LI', {
        name: 'Mẹ Cùng Hợp Đồng',
        dob: '1965-05-05',
      });
      ids.child = await add(fc, '500000001', 'LI', {
        name: 'Con Cùng Hợp Đồng',
      });
      ids.heir = await add(fc, '500000001', 'BEN', { name: 'Em Thụ Hưởng' });
      const policy = await policyOf('500000001');
      // CUS-11: one main insured; anyone else insured is on a product line
      expect(policy).toMatchObject({
        holderClientId: ids.holder,
        insuredClientId: ids.mother,
        insuredName: 'Mẹ Cùng Hợp Đồng',
        clients: [
          { clientId: ids.holder, role: 'PO', source: 'POLICY' },
          { clientId: ids.mother, role: 'LI', source: 'POLICY' },
          { clientId: ids.child, role: 'LI', source: 'PRODUCT' },
          { clientId: ids.heir, role: 'BEN', source: 'POLICY' },
        ],
      });

      // Searching the number lists everyone on the policy, each with their role
      const found = (
        await fc
          .get(`${API}/clients`)
          .query({ q: '500000001', pageSize: 50 })
          .expect(200)
      ).body.items as {
        id: string;
        policies: { policyNo: string; roles: string[] }[];
      }[];
      expect(found.map((item) => item.id).sort()).toEqual(
        [ids.holder, ids.mother, ids.child, ids.heir].sort(),
      );
      expect(found.find((item) => item.id === ids.heir)?.policies).toEqual([
        { policyNo: '500000001', roles: ['BEN'] },
      ]);

      // The policy card names everyone on it
      const { body } = await fc.get(`${API}/clients/${ids.child}`).expect(200);
      expect(body.policies[0].people).toEqual([
        {
          clientId: ids.holder,
          name: 'Phạm Thị Tay',
          roles: ['PO'],
          self: false,
        },
        {
          clientId: ids.mother,
          name: 'Mẹ Cùng Hợp Đồng',
          roles: ['LI'],
          self: false,
        },
        {
          clientId: ids.child,
          name: 'Con Cùng Hợp Đồng',
          roles: ['LI'],
          self: true,
        },
        {
          clientId: ids.heir,
          name: 'Em Thụ Hưởng',
          roles: ['BEN'],
          self: false,
        },
      ]);

      // CUS-11: one holder per policy
      expect(
        (
          await create(fc, {
            policyNo: '500000001',
            role: 'PO',
            name: 'Người Mua Thứ Hai',
          }).expect(409)
        ).body,
      ).toEqual({
        error: 'holder_exists',
        issues: [{ path: 'role', message: 'holder_exists' }],
      });
      // The same person twice on one policy, whatever the case or marks
      expect(
        (
          await create(fc, {
            policyNo: '500000001',
            role: 'BEN',
            name: 'me cung hop dong',
            dob: '1965-05-05',
          }).expect(409)
        ).body.error,
      ).toBe('person_on_policy');
    });

    it("MAN-3 + MAN-4: someone else's policy is refused without telling who is on it; a manager adds only for themselves; GA_HEAD and Admin (decided 04/12/2026) pick an agent or take the policy's", async () => {
      ids.peer = await add(head, '500000099', 'PO', {
        name: 'Khách Nhánh Khác',
        agentCode: PEER,
      });
      const refused = await create(fc, {
        policyNo: '500000099',
        role: 'LI',
        name: 'Dò Số',
      }).expect(403);
      expect(refused.body).toEqual({
        error: 'policy_not_yours',
        issues: [{ path: 'policyNo', message: 'policy_not_yours' }],
      });
      expect((await policyOf('500000099'))?.clients).toHaveLength(1);

      // Changed 27/11/2026: a line manager adds only for themselves; the director gives a client
      // to another agent
      expect(
        (
          await create(um, {
            policyNo: '500000010',
            role: 'PO',
            name: 'Của FC Tuyến Dưới',
            agentCode: FC,
          }).expect(400)
        ).body.error,
      ).toBe('agent_not_found');
      ids.branch = await add(head, '500000010', 'PO', {
        name: 'Của FC Tuyến Dưới',
        agentCode: FC,
      });
      expect((await stored(ids.branch))?.ownerAgentCodes).toEqual([FC]);
      const refusedAgent = async (
        agent: Agent,
        body: Record<string, unknown>,
      ) =>
        (
          await create(agent, {
            role: 'PO',
            name: 'Không Được',
            ...body,
          }).expect(400)
        ).body.error;
      expect(
        await refusedAgent(um, { policyNo: '500000011', agentCode: PEER }),
      ).toBe('agent_not_found');
      expect(
        await refusedAgent(fc, { policyNo: '500000012', agentCode: UM }),
      ).toBe('agent_not_found');
      // The director has an agent code (27/11/2026), so a client they add is theirs by default
      const directors = await add(head, '500000013', 'PO', {
        name: 'Khách Của Giám Đốc',
      });
      expect((await stored(directors))?.ownerAgentCodes).toEqual(['00100001']);
      // On a policy already there, the serving agent is taken when no agent is chosen
      const spouse = await add(head, '500000099', 'LI', {
        name: 'Vợ Khách Nhánh Khác',
      });
      expect((await stored(spouse))?.ownerAgentCodes).toEqual([PEER]);
      // Decided 04/12/2026: Admin gives a client to another agent, as the director does
      const byAdmin = await add(admin, '500000014', 'PO', {
        name: 'Khách Quản Trị Giao',
        agentCode: FC,
      });
      expect((await stored(byAdmin))?.ownerAgentCodes).toEqual([FC]);
      expect((await policyOf('500000014'))?.servicingAgentCode).toBe(FC);
      // ...but an agent the GA does not have is still refused
      expect(
        await refusedAgent(admin, {
          policyNo: '500000015',
          agentCode: '00999999',
        }),
      ).toBe('agent_not_found');
      expect(await policyOf('500000015')).toBeNull();
    });

    it('TEN-7: GA-2 opens no GA-1 client, and the same number in GA-2 is its own policy', async () => {
      const head2 = await as('head', 2);
      await head2.get(`${API}/clients/${ids.holder}`).expect(404);
      await head2
        .patch(`${API}/clients/${ids.holder}`)
        .send({ tier: 'Vàng' })
        .expect(404);
      await create(head2, {
        policyNo: '500000001',
        role: 'PO',
        name: 'Khách GA Khác',
        agentCode: '00200004',
      }).expect(201);
      expect((await policyOf('500000001'))?.clients).toHaveLength(4);
    });
  });

  describe('editing', () => {
    it('test 38 + test 39 + MAN-6: absent keeps, null clears, the birthday follows; history and audit without the phone in clear', async () => {
      await fc
        .patch(`${API}/clients/${ids.holder}`)
        .send({
          name: 'Phạm Thị Tay Mới',
          dob: '1975-12-31',
          phone: null,
          tier: null,
        })
        .expect(204);
      const client = await stored(ids.holder);
      expect(client).toMatchObject({
        name: 'Phạm Thị Tay Mới',
        nameNorm: 'PHAM THI TAY MOI',
        birthDayMonth: '31/12',
        gender: 'Nữ',
      });
      expect(client?.phone).toBeUndefined();
      expect(client?.tier).toBeUndefined();
      // MAN-6: the policy shows the new name of its holder
      expect((await policyOf('500000001'))?.holderName).toBe(
        'Phạm Thị Tay Mới',
      );
      const changes = await connection
        .collection('recordChanges')
        .find({ entity: 'client', entityKey: ids.holder })
        .toArray();
      expect(changes.find((item) => item.field === 'phone')).toMatchObject({
        oldValue: '**********',
      });
      expect(changes.every((item) => item.importId === undefined)).toBe(true);
      await fc
        .patch(`${API}/clients/${ids.holder}`)
        .send({ phone: '12345' })
        .expect(400);
      await fc
        .patch(`${API}/clients/${ids.holder}`)
        .send({ phone: '0987654321' })
        .expect(204);
      // CUS-14: the phone the GA keeps can be searched
      expect(
        (
          await fc.get(`${API}/clients`).query({ q: '7654' }).expect(200)
        ).body.items.map((item: { id: string }) => item.id),
      ).toEqual([ids.holder]);
    });

    it('test 38 + test 43 + CUS-6: the director and Admin (decided 04/12/2026) edit any client; one who only sees it cannot', async () => {
      expect(
        (await admin.get(`${API}/clients/${ids.holder}`).expect(200)).body
          .canEdit,
      ).toBe(true);
      await admin
        .patch(`${API}/clients/${ids.holder}`)
        .send({ tier: 'Bạc' })
        .expect(204);
      expect((await stored(ids.holder))?.tier).toBe('Bạc');
      await head
        .patch(`${API}/clients/${ids.peer}`)
        .send({ tier: 'Vàng' })
        .expect(204);
      await admin
        .patch(`${API}/clients/${ids.peer}`)
        .send({ tier: 'Vàng' })
        .expect(204);
      await fc
        .patch(`${API}/clients/${ids.peer}`)
        .send({ tier: 'Bạc' })
        .expect(404);
      // Decided 15/12/2026: a line manager reads the clients of their line but does not edit them
      await um
        .patch(`${API}/clients/${ids.holder}`)
        .send({ tier: 'Bạc' })
        .expect(403);
      // CUS-6: someone who sees a client without owning it (a see-only link, as a client sheet's
      // scope gives) reads it but does not edit it
      await ownerDb().query(
        `UPDATE clients SET visible_agent_codes = array_append(visible_agent_codes, $2) WHERE id = $1`,
        [ids.holder, UM],
      );
      try {
        expect(
          (await um.get(`${API}/clients/${ids.holder}`).expect(200)).body
            .canEdit,
        ).toBe(false);
        const refused = await um
          .patch(`${API}/clients/${ids.holder}`)
          .send({ name: 'Quản Lý Sửa' })
          .expect(403);
        expect(refused.body.error).toBe('client_not_yours');
      } finally {
        await ownerDb().query(
          `UPDATE clients SET visible_agent_codes = array_remove(visible_agent_codes, $2) WHERE id = $1`,
          [ids.holder, UM],
        );
      }
    });

    it("test 40 + POL-1 + POL-3: a policy added later is the client's, served at 100% by their agent; Admin adds one too (decided 04/12/2026); a line manager may not; one outside scope is 404", async () => {
      await fc
        .post(`${API}/clients/${ids.second}/policies`)
        .send(
          policyBody('500000020', {
            products: [
              {
                productCode: 'AN_TAM_SONG_HANH',
                sumAssuredVnd: 500_000_000,
                termYears: 20,
              },
              {
                productCode: 'BH_TAI_NAN_CAO_CAP',
                insuredName: 'Bé Con',
                insuredDob: '2015-04-02',
                insuredGender: 'Nữ',
                sumAssuredVnd: 100_000_000,
              },
            ],
          }),
        )
        .expect(201);
      const policy = await policyOf('500000020');
      expect(policy).toMatchObject({
        origin: 'MANUAL',
        holderClientId: ids.second,
        insuredClientId: ids.second,
        servicingAgentCode: FC,
        clients: [
          { clientId: ids.second, role: 'PO', source: 'POLICY' },
          { clientId: ids.second, role: 'LI', source: 'POLICY' },
        ],
      });
      // PRD-3: the holder's line is theirs; another person keeps a name only
      expect(policy?.products[0]).toMatchObject({
        insuredClientId: ids.second,
      });
      expect(policy?.products[1]).toMatchObject({
        insuredName: 'Bé Con',
        productCode: 'BH_TAI_NAN_CAO_CAP',
      });
      expect(policy?.products[1].insuredClientId).toBeUndefined();
      expect(
        (await stored(ids.second))?.agentLinks
          .map((link: { source: string }) => link.source)
          .sort(),
      ).toEqual(['MANUAL', 'POLICY_HOLDER', 'POLICY_INSURED']);

      // Decided 15/12/2026: a line manager reads the client of their line but adds no policy to it
      await um
        .post(`${API}/clients/${ids.second}/policies`)
        .send(policyBody('500000030'))
        .expect(403);
      expect(await policyOf('500000030')).toBeNull();
      // Decided 04/12/2026: Admin edits every client; the policy is still served by the client's agent
      await admin
        .post(`${API}/clients/${ids.second}/policies`)
        .send(policyBody('500000031'))
        .expect(201);
      expect(await policyOf('500000031')).toMatchObject({
        holderClientId: ids.second,
        servicingAgentCode: FC,
      });
      await fc
        .post(`${API}/clients/${ids.peer}/policies`)
        .send(policyBody('500000032'))
        .expect(404);
      // A policy may be added with its number only
      await fc
        .post(`${API}/clients/${ids.second}/policies`)
        .send({ policyNo: '500000033' })
        .expect(201);
      expect((await policyOf('500000033'))?.status).toBeUndefined();
    });

    it('test 40: a refused policy changes nothing', async () => {
      const cases: [Record<string, unknown>, number, string][] = [
        [policyBody('500000020'), 409, 'policy_exists'],
        [policyBody('12345'), 400, 'invalid_policy_no'],
        [
          policyBody('500000021', { products: [{ productCode: 'KHONG_CO' }] }),
          400,
          'unknown_product',
        ],
        [policyBody('500000023', { agentCode: PEER }), 400, 'agent_not_found'],
      ];
      for (const [policy, status, error] of cases) {
        const { body } = await fc
          .post(`${API}/clients/${ids.second}/policies`)
          .send(policy)
          .expect(status);
        expect(body.error).toBe(error);
      }
      const repeated = await fc
        .post(`${API}/clients/${ids.second}/policies`)
        .send(
          policyBody('500000024', {
            products: [
              { productCode: 'AN_TAM_SONG_HANH' },
              { productCode: 'AN_TAM_SONG_HANH' },
            ],
          }),
        )
        .expect(409);
      expect(repeated.body.issues).toEqual([
        { path: 'products.1.productCode', message: 'program_repeated' },
      ]);
      for (const policyNo of ['500000021', '500000023', '500000024'])
        expect(await policyOf(policyNo)).toBeNull();
    });

    it("POL-2 + CUS-6: any other insured is a name only, so nobody takes over another agent's client by naming them", async () => {
      await fc
        .post(`${API}/clients/${ids.second}/policies`)
        .send(policyBody('500000036', { insuredName: 'Khách Nhánh Khác' }))
        .expect(201);
      const policy = await policyOf('500000036');
      expect(policy).toMatchObject({
        holderClientId: ids.second,
        insuredName: 'Khách Nhánh Khác',
        clients: [{ clientId: ids.second, role: 'PO', source: 'POLICY' }],
      });
      expect(policy?.insuredClientId).toBeUndefined();
      expect((await stored(ids.peer))?.ownerAgentCodes).toEqual([PEER]);
    });

    it('test 41 + POL-4: editing replaces every programme line; the number, the agent and the holder stay; only a policy of this client', async () => {
      const edit = {
        ...policyFields,
        status: 'Mất hiệu lực',
        products: [
          { productCode: 'BH_CHAM_SOC_SUC_KHOE', sumAssuredVnd: 200_000_000 },
        ],
      };
      // The number and the agent are not part of an edit
      await fc
        .patch(`${API}/clients/${ids.second}/policies/500000020`)
        .send({ ...edit, policyNo: '999999999' })
        .expect(400);
      await fc
        .patch(`${API}/clients/${ids.second}/policies/500000020`)
        .send({ ...edit, agentCode: '00100003' })
        .expect(400);
      await fc
        .patch(`${API}/clients/${ids.second}/policies/500000020`)
        .send(edit)
        .expect(204);
      const policy = await policyOf('500000020');
      expect(policy).toMatchObject({
        status: 'Mất hiệu lực',
        servicingAgentCode: FC,
        policyNo: '500000020',
        holderClientId: ids.second,
      });
      expect(policy?.products).toEqual([
        expect.objectContaining({
          productCode: 'BH_CHAM_SOC_SUC_KHOE',
          sumAssuredVnd: 200_000_000,
        }),
      ]);
      const changes = await connection
        .collection('recordChanges')
        .find({ entity: 'policy', entityKey: '500000020' })
        .toArray();
      expect(
        changes
          .map((item) => String(item.field))
          .sort((a, b) => a.localeCompare(b)),
      ).toEqual(['products', 'status']);

      // From the page of someone else on the policy, the holder stays who they are
      const wife = await add(fc, '500000020', 'LI', { name: 'Vợ Có Hợp Đồng' });
      await fc
        .patch(`${API}/clients/${wife}/policies/500000020`)
        .send({ ...edit, status: 'Đang hiệu lực' })
        .expect(204);
      expect(await policyOf('500000020')).toMatchObject({
        status: 'Đang hiệu lực',
        holderClientId: ids.second,
        insuredClientId: ids.second,
      });

      await fc
        .patch(`${API}/clients/${ids.holder}/policies/500000020`)
        .send(edit)
        .expect(404);
      // A line manager reads it but does not edit it (15/12/2026); Admin edits it as the director
      // does (decided 04/12/2026)
      await um
        .patch(`${API}/clients/${ids.second}/policies/500000020`)
        .send(edit)
        .expect(403);
      await admin
        .patch(`${API}/clients/${ids.second}/policies/500000020`)
        .send({ ...edit, status: 'Đang hiệu lực' })
        .expect(204);
      expect(await policyOf('500000020')).toMatchObject({
        status: 'Đang hiệu lực',
        servicingAgentCode: FC,
        holderClientId: ids.second,
      });
    });

    it('TENANT-5: a hidden product is not offered for a new line, but a line that has it may stay', async () => {
      const owner = ownerDb();
      await owner.query(
        `UPDATE products SET active = false WHERE product_code = 'BH_CHAM_SOC_SUC_KHOE'`,
      );
      try {
        const refused = await fc
          .post(`${API}/clients/${ids.second}/policies`)
          .send(
            policyBody('500000040', {
              products: [{ productCode: 'BH_CHAM_SOC_SUC_KHOE' }],
            }),
          )
          .expect(400);
        expect(refused.body).toEqual({
          error: 'unknown_product',
          issues: [
            { path: 'products.0.productCode', message: 'unknown_product' },
          ],
        });
        // 500000020 already carries it, so editing that policy keeps working
        await fc
          .patch(`${API}/clients/${ids.second}/policies/500000020`)
          .send({
            ...policyFields,
            products: [
              {
                productCode: 'BH_CHAM_SOC_SUC_KHOE',
                sumAssuredVnd: 250_000_000,
              },
            ],
          })
          .expect(204);
      } finally {
        await owner.query(
          `UPDATE products SET active = true WHERE product_code = 'BH_CHAM_SOC_SUC_KHOE'`,
        );
      }
    });
  });

  it('test 35 + MAN-8 + POL-5: a Success file finds the client added by hand through their policy, then updates the same record', async () => {
    const before = await connection.collection('clients').countDocuments({});
    // Decided 06/12/2026: a GA file that updates a FC's policy comes from someone without an agent
    // code; a director with one imports only their own data
    const importFile = (
      sheets: { name: string; headers: string[]; rows: string[][] }[],
    ) =>
      withoutAgentCode(demoEmail(1, 'head'), async () => {
        const start = (
          await head
            .post(`${API}/imports`)
            .send({
              fileName: 'success.xlsx',
              snapshotDate: '2026-11-10',
              kind: 'SUCCESS',
              scope: 'CLIENTS',
              sheets: sheets.map(({ name, headers }) => ({ name, headers })),
            })
            .expect(201)
        ).body;
        for (const sheet of sheets)
          await head
            .post(`${API}/imports/${start.id}/rows`)
            .send({
              sheet: sheet.name,
              rows: sheet.rows.map((c, index) => ({ r: index + 2, c })),
            })
            .expect(200);
        await head.post(`${API}/imports/${start.id}/validate`).expect(200);
        return (
          await head.post(`${API}/imports/${start.id}/commit`).expect(200)
        ).body as {
          sheets: { name: string; inserted: number; updated: number }[];
        };
      });
    const done = await importFile([
      {
        name: '02_Clients',
        headers: ['Mã Khách Hàng', 'Bên Mua BH', 'Nhóm Khách Hàng'],
        rows: [['5000000001', 'Tên Theo Success', 'Kim Cương']],
      },
      {
        name: '03_Policies',
        headers: [
          'Số HĐBH',
          'Mã KH BMBH',
          'Mã đại lý',
          'Bên mua BH',
          'NĐBH chính',
          'Tình trạng',
          'Ngày hiệu lực',
          'Ngày đáo hạn',
          'Tỉ lệ chia',
          'Định kỳ đóng phí',
          'Phí định kỳ/cơ bản định kỳ',
        ],
        rows: [
          [
            '500000001',
            '5000000001',
            FC,
            'TÊN THEO SUCCESS',
            'MẸ CÙNG HỢP ĐỒNG',
            'Đang hiệu lực',
            '01/06/2024',
            '01/06/2044',
            '100',
            'Năm',
            '12000000',
          ],
        ],
      },
      {
        name: '04_Policy_Products',
        headers: [
          'Số HĐBH',
          'product_code',
          'product_role',
          'Số tiền bảo hiểm',
        ],
        rows: [['500000020', 'BH_CHAM_SOC_SUC_KHOE', 'Bổ trợ', '900000000']],
      },
    ]);
    expect(
      done.sheets.map((sheet) => [sheet.name, sheet.inserted, sheet.updated]),
    ).toEqual([
      ['02_Clients', 0, 1],
      ['03_Policies', 0, 1],
      ['04_Policy_Products', 0, 1],
    ]);
    // Decided 07/12/2026: the file names the holder added by hand by their code: updated, not duplicated
    expect(await clientIdOf('5000000001')).toBe(ids.holder);
    expect(await connection.collection('clients').countDocuments({})).toBe(
      before,
    );
    expect(await stored(ids.holder)).toMatchObject({
      name: 'Tên Theo Success',
      tier: 'Kim Cương',
      phone: '0987654321',
      origin: 'MANUAL',
    });
    const policy = await policyOf('500000001');
    expect(policy).toMatchObject({
      status: 'Đang hiệu lực',
      holderClientId: ids.holder,
      insuredClientId: ids.mother,
    });
    expect(policy?.clients).toHaveLength(4);
    // Decided 29/11/2026: once Success has written them, neither is labelled "Nhập tay" any more
    const shown = (await head.get(`${API}/clients/${ids.holder}`).expect(200))
      .body as {
      client: { manual: boolean };
      policies: { policyNo: string; manual: boolean }[];
    };
    expect(shown.client.manual).toBe(false);
    expect(
      shown.policies.find((item) => item.policyNo === '500000001')?.manual,
    ).toBe(false);
    // The file's blank insured code matched the hand-entered line of the main insured; its term stayed
    expect((await policyOf('500000020'))?.products).toEqual([
      expect.objectContaining({
        productCode: 'BH_CHAM_SOC_SUC_KHOE',
        sumAssuredVnd: 900_000_000,
      }),
    ]);
  });

  it('decided 07/12/2026: a client is added with the client file columns; a stored policy only takes what it lacks', async () => {
    const id = await add(fc, '500000880', 'PO', {
      name: 'Khách Đủ Cột',
      successCode: '0050000880',
      province: 'Thành phố Hà Nội',
      usesDconnect: true,
      ekycRegistered: true,
      ekycRegisteredAt: '2026-09-23T01:11:00.000Z',
      policy: {
        insuredName: 'Khách Đủ Cột',
        status: 'Đang hiệu lực',
        effectiveDate: '2026-09-29',
        maturityDate: '2095-09-29',
        premiumFrequency: 'Năm',
        plannedPremiumVnd: 22252000,
        basePremiumVnd: 22252000,
        unpaidPremiumVnd: 0,
        aplDebtVnd: 0,
        hasBeneficiary: true,
      },
    });
    expect(await stored(id)).toMatchObject({
      province: 'Thành phố Hà Nội',
      usesDconnect: true,
      ekycRegistered: true,
    });
    // Money columns come back as text (bigint)
    // A new number starts the policy with every column; the holder is also its main insured
    expect(await policyOf('500000880')).toMatchObject({
      status: 'Đang hiệu lực',
      effectiveDate: '2026-09-29',
      maturityDate: '2095-09-29',
      premiumFrequency: 'Năm',
      plannedPremiumVnd: '22252000',
      basePremiumVnd: '22252000',
      unpaidPremiumVnd: '0',
      aplDebtVnd: '0',
      hasBeneficiary: true,
      holderClientId: id,
      insuredClientId: id,
    });
    // Someone else added on it: the policy keeps what it has and takes only what it lacked
    await add(fc, '500000881', 'PO', { name: 'Khách Hợp Đồng Trống' });
    await add(fc, '500000881', 'BEN', {
      name: 'Người Thụ Hưởng',
      policy: { status: 'Đang hiệu lực', insuredName: 'Con Của Khách' },
    });
    expect(await policyOf('500000881')).toMatchObject({
      status: 'Đang hiệu lực',
      insuredName: 'Con Của Khách',
    });
    await add(fc, '500000881', 'BEN', {
      name: 'Người Thụ Hưởng Hai',
      policy: { status: 'Mất hiệu lực', insuredName: 'Người Khác' },
    });
    expect(await policyOf('500000881')).toMatchObject({
      status: 'Đang hiệu lực',
      insuredName: 'Con Của Khách',
    });
    const history = await connection
      .collection('recordChanges')
      .find({ entity: 'policy', entityKey: '500000881', field: 'status' })
      .toArray();
    expect(history.map((change) => change.newValue)).toEqual(['Đang hiệu lực']);
    // The details are checked like a policy's own form
    await create(fc, {
      policyNo: '500000882',
      role: 'PO',
      name: 'Sai Định Kỳ',
      policy: { premiumFrequency: 'Hai năm' },
    }).expect(400);
  });

  it('MAN-2 + MAN-8 (decided 07/12/2026): the Success client code typed by hand; the next file updates that client', async () => {
    const CODE = '0050000777';
    // Required for the policy holder, exactly 10 digits, leading zeros kept
    for (const successCode of [
      undefined,
      '',
      '123',
      '00500007770',
      '005000077A',
    ]) {
      const { body } = await create(fc, {
        policyNo: '500000777',
        role: 'PO',
        name: 'Mã Sai',
        successCode,
      }).expect(400);
      expect(body).toEqual({
        error: 'invalid_client_code',
        issues: [{ path: 'successCode', message: 'invalid_client_code' }],
      });
    }
    const id = await add(fc, '500000777', 'PO', {
      name: 'Khách Có Mã',
      successCode: CODE,
    });
    expect(await clientIdOf(CODE)).toBe(id);
    const shown = (await fc.get(`${API}/clients/${id}`).expect(200)).body as {
      client: { successCode: string | null };
    };
    expect(shown.client.successCode).toBe(CODE);
    // Only the policy holder must carry one: the insured may have no code in the client file
    const insured = await add(fc, '500000777', 'LI', {
      name: 'Con Chưa Có Mã',
    });
    expect((await stored(insured))?.successCode).toBeUndefined();
    // Another client of the GA with the same code is refused, without saying whose it is
    const taken = await create(fc, {
      policyNo: '500000778',
      role: 'PO',
      name: 'Người Khác',
      successCode: CODE,
    }).expect(409);
    expect(taken.body).toEqual({
      error: 'client_code_exists',
      issues: [{ path: 'successCode', message: 'client_code_exists' }],
    });
    const other = await add(fc, '500000779', 'PO', { name: 'Khách Khác Mã' });
    await fc
      .patch(`${API}/clients/${other}`)
      .send({ successCode: CODE })
      .expect(409);
    // Changed by hand, written in the history; never removed
    await fc
      .patch(`${API}/clients/${other}`)
      .send({ successCode: '0050000779' })
      .expect(204);
    expect(await clientIdOf('0050000779')).toBe(other);
    const changes = await connection
      .collection('recordChanges')
      .find({ entity: 'client', entityKey: other, field: 'successCode' })
      .toArray();
    expect(changes.map((change) => change.newValue)).toEqual(['0050000779']);
    for (const successCode of [null, ''])
      expect(
        (
          await fc
            .patch(`${API}/clients/${other}`)
            .send({ successCode })
            .expect(400)
        ).body.error,
      ).toBe('invalid_client_code');
    expect(await clientIdOf('0050000779')).toBe(other);
    // Another GA keeps its own codes (TEN-7)
    const fc2 = await as('fc', 2);
    await create(fc2, {
      policyNo: '500000777',
      role: 'PO',
      name: 'Khách GA 2',
      successCode: CODE,
    }).expect(201);
    expect((await fc2.get(`${API}/clients/${id}`)).status).toBe(404);
    // MAN-8: the file names the client by that code and updates the same record
    const done = await withoutAgentCode(demoEmail(1, 'head'), async () => {
      const start = (
        await head
          .post(`${API}/imports`)
          .send({
            fileName: 'success.xlsx',
            kind: 'SUCCESS',
            scope: 'CLIENTS',
            sheets: [
              {
                name: '02_Clients',
                headers: [
                  'Mã Khách Hàng',
                  'Bên Mua BH',
                  'Nhóm Khách Hàng',
                  'Tỉnh/ Thành phố',
                  'Thời gian đăng ký eKYC',
                  'Email',
                ],
              },
            ],
          })
          .expect(201)
      ).body as { id: string };
      await head
        .post(`${API}/imports/${start.id}/rows`)
        .send({
          sheet: '02_Clients',
          rows: [
            {
              r: 2,
              c: [CODE, 'Tên Theo File', 'Vàng', 'Hà Nội', '23/9/26 08:11', ''],
            },
          ],
        })
        .expect(200);
      await head.post(`${API}/imports/${start.id}/validate`).expect(200);
      return (await head.post(`${API}/imports/${start.id}/commit`).expect(200))
        .body as {
        sheets: { name: string; inserted: number; updated: number }[];
      };
    });
    expect(done.sheets[0]).toMatchObject({ inserted: 0, updated: 1 });
    expect(await clientIdOf(CODE, ga1)).toBe(id);
    expect(await stored(id)).toMatchObject({
      name: 'Tên Theo File',
      tier: 'Vàng',
      successCode: CODE,
      province: 'Thành phố Hà Nội',
    });
    // Decided 07/12/2026: the client file's d/m/yy time; a blank cell leaves the field blank
    const after = (await fc.get(`${API}/clients/${id}`).expect(200)).body as {
      client: { ekycRegisteredAt: string; email: string | null };
    };
    expect(after.client.ekycRegisteredAt).toBe('2026-09-23T01:11:00.000Z');
    expect(after.client.email).toBeNull();
    // The province is also entered by hand on the client page, with its history
    await fc
      .patch(`${API}/clients/${id}`)
      .send({ province: 'Đà Nẵng' })
      .expect(204);
    // Decided 07/12/2026: saved by its official name
    expect((await stored(id))?.province).toBe('Thành phố Đà Nẵng');
    const moved = await connection
      .collection('recordChanges')
      .find({ entity: 'client', entityKey: id, field: 'province' })
      .toArray();
    expect(moved.map((change) => change.newValue)).toContain('Thành phố Đà Nẵng');
  });
});
