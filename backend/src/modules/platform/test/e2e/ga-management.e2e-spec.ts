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

/**
 * TENANT-2..TENANT-4, TEN-6: the Platform Admin's console of GAs. Moved from auth.e2e-spec.ts in
 * G4, with the console's status filter that sat in its audit block.
 */
describe('Platform console of GAs (e2e)', () => {
  let app: INestApplication;

  const http = () => request(app.getHttpServer());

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
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('platform', () => {
    const platformAdmin = () =>
      signIn(
        process.env.PLATFORM_ADMIN_EMAIL!,
        process.env.PLATFORM_ADMIN_PASSWORD!,
      );

    it('TENANT-2: creates a GA with an invited head; ga_code_taken on duplicate', async () => {
      const admin = await platformAdmin();
      const dto = {
        gaCode: 'ga-new-1',
        name: 'GA mới',
        head: {
          email: 'head.new@test.local',
          name: 'Chủ mới',
          agentCode: '00900001',
        },
      };
      const { body } = await admin
        .post(`${API}/platform/tenants`)
        .send(dto)
        .expect(201);
      expect(body.tenant.gaCode).toBe('GA-NEW-1');
      expect(body.head.status).toBe('INVITED');
      expect(body.head.roles).toEqual(['GAD']);

      const again = await admin
        .post(`${API}/platform/tenants`)
        .send({ ...dto, head: { ...dto.head, email: 'other@test.local' } })
        .expect(409);
      expect(again.body.error).toBe('ga_code_taken');
      // The transaction rolled back, so the second head was not left behind
      expect(
        await connection
          .collection('users')
          .countDocuments({ email: 'other@test.local' }),
      ).toBe(0);

      const head = request.agent(app.getHttpServer());
      await head
        .post(`${API}/invites/accept`)
        .send({ token: inviteToken(body.inviteUrl), password: PASSWORD })
        .expect(201);
      expect(
        (await head.get(`${API}/me`).expect(200)).body.permissions,
      ).toContain('users.manage');
    });

    it('TEN-6: reading a tenant writes CROSS_TENANT_READ before returning data', async () => {
      const admin = await platformAdmin();
      const { body: tenants } = await admin
        .get(`${API}/platform/tenants`)
        .query({ q: 'GA-HN' })
        .expect(200);
      const id = tenants.items[0].id;
      expect(tenants.items[0].users).toBeGreaterThan(0);

      const { body } = await admin
        .get(`${API}/platform/tenants/${id}/users`)
        .expect(200);
      expect(body.total).toBeGreaterThan(0);

      const head = await signIn(demoEmail(1, 'head'));
      const audit = await head
        .get(`${API}/audit`)
        .query({ action: 'CROSS_TENANT_READ' })
        .expect(200);
      expect(audit.body.total).toBeGreaterThan(0);
      // DLVN staff appear by role only: nothing that identifies the person
      const [event] = audit.body.items;
      expect(event.actor).toEqual({ kind: 'platform' });
      expect(event).not.toHaveProperty('ip');
      expect(event).not.toHaveProperty('userAgent');
      expect(event).not.toHaveProperty('userId');
    });

    it('TENANT-3: suspension gives 401 on the next request and can be reversed', async () => {
      const admin = await platformAdmin();
      const { body: tenants } = await admin
        .get(`${API}/platform/tenants`)
        .query({ q: 'GA-HCM' })
        .expect(200);
      const id = tenants.items[0].id;
      const fc = await signIn(demoEmail(2, 'fc'));

      await admin
        .patch(`${API}/platform/tenants/${id}`)
        .send({ status: 'suspended' })
        .expect(204);
      await fc.get(`${API}/me`).expect(401);
      await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: demoEmail(2, 'fc'), password: PASSWORD })
        .expect(401);

      await admin
        .patch(`${API}/platform/tenants/${id}`)
        .send({ status: 'active' })
        .expect(204);
      await fc.get(`${API}/me`).expect(200);
    });

    it('tenants list: filters by status for the platform only', async () => {
      const admin = await signIn(
        process.env.PLATFORM_ADMIN_EMAIL!,
        process.env.PLATFORM_ADMIN_PASSWORD!,
      );
      const list = async (status: string) =>
        (
          await admin
            .get(`${API}/platform/tenants`)
            .query({ status, pageSize: 50 })
            .expect(200)
        ).body.items as {
          status: string;
        }[];
      const active = await list('active');
      expect(active.length).toBeGreaterThan(0);
      for (const tenant of active) expect(tenant.status).toBe('active');
      for (const tenant of await list('suspended'))
        expect(tenant.status).toBe('suspended');
      await admin
        .get(`${API}/platform/tenants`)
        .query({ status: 'gone' })
        .expect(400);

      const head = await signIn(demoEmail(1, 'head'));
      await head
        .get(`${API}/platform/tenants`)
        .query({ status: 'active' })
        .expect(403);
    });
  });
});
