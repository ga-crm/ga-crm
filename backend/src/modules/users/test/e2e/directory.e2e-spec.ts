import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * USER-7, TEN-5, TEN-7: GET /users and GET /users/:id.
 * Split from backend/test/auth.e2e-spec.ts in G4 without changing a case.
 */
describe('User list and detail (e2e)', () => {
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

  beforeAll(async () => {
    app = await startApp();

    await seedDemoData(app, PASSWORD);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('TEN: tenant isolation', () => {
    it('TEN-7: a GA-1 user gets 404 for a GA-2 user id, on read and write', async () => {
      const head2 = await signIn(demoEmail(2, 'head'));
      const { body } = await head2
        .get(`${API}/users`)
        .query({ q: demoEmail(2, 'fc') })
        .expect(200);
      const ga2UserId = body.items[0].id;

      const head1 = await signIn(demoEmail(1, 'head'));
      expect(
        (await head1.get(`${API}/users/${ga2UserId}`).expect(404)).body,
      ).toEqual({ error: 'not_found' });
      await head1
        .patch(`${API}/users/${ga2UserId}`)
        .send({ name: 'Hacked' })
        .expect(404);
      await head1.delete(`${API}/users/${ga2UserId}`).expect(404);
    });

    it('TEN-5: an OR search never escapes the tenant filter', async () => {
      const head1 = await signIn(demoEmail(1, 'head'));
      const { body } = await head1
        .get(`${API}/users`)
        .query({ q: 'gacrm.local', pageSize: 50 })
        .expect(200);
      expect(body.total).toBeGreaterThan(0);
      for (const user of body.items) expect(user.email).toMatch(/@ga1\./);
    });
  });

  describe('AUD: audit trail', () => {
    it('users list: filters by role and sorts by last sign-in', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const list = async (query: Record<string, string | number>) =>
        (await head.get(`${API}/users`).query(query).expect(200)).body
          .items as {
          email: string;
          roles: string[];
          lastLoginAt: string | null;
        }[];

      const managers = await list({ role: 'BM', pageSize: 50 });
      expect(managers.length).toBeGreaterThan(0);
      for (const user of managers) expect(user.roles).toContain('BM');
      // TEN-7: no other GA in the result
      for (const user of managers) expect(user.email).not.toContain('@ga2.');

      const stamp = (user: { lastLoginAt: string | null }) =>
        user.lastLoginAt ? new Date(user.lastLoginAt).getTime() : 0;
      const latest = (await list({ order: 'desc', pageSize: 50 })).map(stamp);
      expect(latest).toEqual([...latest].sort((a, b) => b - a));
      const earliest = (await list({ order: 'asc', pageSize: 50 })).map(stamp);
      expect(earliest).toEqual([...earliest].sort((a, b) => a - b));
      await head.get(`${API}/users`).query({ order: 'up' }).expect(400);
    });
  });
});
