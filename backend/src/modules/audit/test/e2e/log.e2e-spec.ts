import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { TenantDb } from '../../../../core/tenancy/tenant-db.js';
import { seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/** AUD-1, AUD-4: the audit trail as written. Moved from auth.e2e-spec.ts in G4. */
describe('Audit trail (e2e)', () => {
  let app: INestApplication;

  /** A cookie-keeping client, like a browser. */
  const signIn = async (email: string, password = PASSWORD) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email, password })
      .expect(200);
    return agent;
  };
  const inviteToken = (url: string) => url.split('/invite/')[1];

  beforeAll(async () => {
    app = await startApp();

    await seedDemoData(app, PASSWORD);
    // What the platform cases left in the platform's chain before these ran (TENANT-2,
    // TENANT-3): a new GA whose head accepted the invite, suspended and reactivated
    const admin = await signIn(
      process.env.PLATFORM_ADMIN_EMAIL!,
      process.env.PLATFORM_ADMIN_PASSWORD!,
    );
    const { body } = await admin
      .post(`${API}/platform/tenants`)
      .send({
        gaCode: 'ga-new-1',
        name: 'GA mới',
        head: {
          email: 'head.new@test.local',
          name: 'Chủ mới',
          agentCode: '00900001',
        },
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`${API}/invites/accept`)
      .send({ token: inviteToken(body.inviteUrl), password: PASSWORD })
      .expect(201);
    for (const status of ['suspended', 'active'])
      await admin
        .patch(`${API}/platform/tenants/${body.tenant.id}`)
        .send({ status })
        .expect(204);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('AUD: audit trail', () => {
    it('AUD-1: the chain links every event to the previous hash of its tenant', async () => {
      const events = await connection
        .collection('auditEvents')
        .find({ tenantId: null })
        .sort({ at: 1, _id: 1 })
        .toArray();
      expect(events.length).toBeGreaterThan(0);
      const hashes = new Set(events.map((event) => event.hash));
      expect(hashes.size).toBe(events.length);
      for (const event of events.slice(1))
        expect(hashes.has(event.prevHash)).toBe(true);
    });

    it('AUD-1: audit events cannot be changed through the API role (section 22.4)', async () => {
      const tenantDb = app.get(TenantDb);
      const { id: tenantId } = (
        await ownerDb().query<{ id: string }>(
          `SELECT id FROM tenants WHERE ga_code = 'GA-HN'`,
        )
      ).rows[0];
      for (const change of [
        `UPDATE audit_events SET action = 'LOGIN' WHERE tenant_id = $1`,
        `DELETE FROM audit_events WHERE tenant_id = $1`,
      ])
        await expect(
          tenantDb.run({ tenantId }, (db) => db.query(change, [tenantId])),
        ).rejects.toThrow(/permission denied/);
    });

    it('AUD-4: audit metadata never holds passwords or hashes', async () => {
      const events = await connection
        .collection('auditEvents')
        .find({})
        .toArray();
      expect(JSON.stringify(events)).not.toMatch(
        /passwordHash|tokenHash|demo-password/,
      );
    });
  });
});
