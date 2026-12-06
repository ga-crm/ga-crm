import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import {
  PERMISSIONS_VERSION,
  TenantPermissionsService,
} from '../../../tenants/tenants.api.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const PEER = '00100097';
type Agent = ReturnType<typeof request.agent>;

/** Section 5.4: the GA's programme catalogue (slice 4b). */
describe('Insurance programmes (e2e)', () => {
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
  const programs = async (agent: Agent) =>
    (await agent.get(`${API}/programs`).expect(200)).body.items as {
      id: string;
      code: string;
      label: string;
      productRole: string;
      active: boolean;
    }[];

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, admin, fc, um] = await Promise.all(
      ['head', 'admin', 'fc', 'um'].map((key) => as(key)),
    );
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

  describe('programme catalogue', () => {
    it('test 18 + PRG-2 + PRG-3: three defaults that everyone reads; only GA_HEAD and catalog.manage edit', async () => {
      expect(
        (await programs(fc)).map((item) => [item.code, item.productRole]),
      ).toEqual([
        ['AN_TAM_SONG_HANH', 'Chính'],
        ['BH_CHAM_SOC_SUC_KHOE', 'Bổ trợ'],
        ['BH_TAI_NAN_CAO_CAP', 'Bổ trợ'],
      ]);
      for (const agent of [fc, um]) {
        await agent
          .post(`${API}/programs`)
          .send({ label: 'Thử', productRole: 'Chính' })
          .expect(403);
      }
      const { body } = await admin
        .post(`${API}/programs`)
        .send({
          label: 'Hưu Trí An Nhàn',
          productRole: 'Chính',
          productCode: 'P777',
        })
        .expect(201);
      expect(body).toMatchObject({
        code: 'HUU_TRI_AN_NHAN',
        productCode: 'P777',
        active: true,
      });
      expect(
        (
          await head
            .post(`${API}/programs`)
            .send({ label: 'hưu trí an nhàn', productRole: 'Bổ trợ' })
            .expect(409)
        ).body.error,
      ).toBe('program_exists');

      // PRG-4: renaming keeps the code
      const renamed = (
        await head
          .patch(`${API}/programs/${body.id}`)
          .send({ label: 'Hưu Trí Vững Vàng' })
          .expect(200)
      ).body;
      expect(renamed).toMatchObject({
        code: 'HUU_TRI_AN_NHAN',
        label: 'Hưu Trí Vững Vàng',
      });
      await head.delete(`${API}/programs/${body.id}`).expect(204);
      expect(
        await connection
          .collection('auditEvents')
          .countDocuments({ entity: 'insurance_program' }),
      ).toBe(3);
    });

    it('PERM-2: a new GA starts at the latest permissions version, so a restart never grants back what its head removed', async () => {
      // The demo GAs were created after the app started, through TenantRegistryService.create
      const { rows } = await ownerDb().query<{ permissions_version: number }>(
        'SELECT permissions_version FROM tenant_settings',
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(
        rows.every((row) => row.permissions_version === PERMISSIONS_VERSION),
      ).toBe(true);
    });

    it('test 11 + PERM-2 (decided 04/12/2026): an older GA is raised to the current version without the Admin row coming back', async () => {
      const owner = ownerDb();
      // An older GA: before version 1
      await owner.query(`UPDATE tenant_settings SET permissions_version = 0`);
      await app.get(TenantPermissionsService).onModuleInit();
      const { rows: all } = await owner.query<{
        grants: Record<string, string[]>;
        permissions_version: number;
      }>('SELECT grants, permissions_version FROM tenant_settings');
      for (const item of all) {
        expect(item.permissions_version).toBe(PERMISSIONS_VERSION);
        // Admin holds every permission outside the matrix, as the director does
        expect(Object.keys(item.grants)).not.toContain('ADMIN');
      }
      // Nothing was granted, so no permission change is audited for it
      const { rows: grantsAudit } = await owner.query(
        `SELECT 1 FROM audit_events
          WHERE action = 'PERMISSION_CHANGE' AND meta ? 'permissionsVersion'`,
      );
      expect(grantsAudit).toHaveLength(0);
    });

    it('TEN-7: GA-2 has its own catalogue', async () => {
      const head2 = await as('head', 2);
      const ga1 = await programs(head);
      await head2
        .patch(`${API}/programs/${ga1[0].id}`)
        .send({ label: 'Chiếm' })
        .expect(404);
      expect((await programs(head2))[0].label).toBe('An Tâm Song Hành');
    });
  });
});
