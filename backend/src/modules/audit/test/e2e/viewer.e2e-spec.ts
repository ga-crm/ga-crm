import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/** AUD-5, UI-3: the audit log screen of a GA. Moved from auth.e2e-spec.ts in G4. */
describe('Audit log screen (e2e)', () => {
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
  // Decided 29/11/2026: every account of a GA carries an agent code (ROLE-2), so each invite gets one
  let codes = 0;
  const freshCode = () => `0019${String(++codes).padStart(4, '0')}`;

  beforeAll(async () => {
    app = await startApp();

    await seedDemoData(app, PASSWORD);
    // What the platform cases left in GA-1's log before these ran (TEN-6): a CROSS_TENANT_READ
    const admin = await signIn(
      process.env.PLATFORM_ADMIN_EMAIL!,
      process.env.PLATFORM_ADMIN_PASSWORD!,
    );
    const tenants = await admin
      .get(`${API}/platform/tenants`)
      .query({ q: 'GA-HN' })
      .expect(200);
    await admin
      .get(`${API}/platform/tenants/${tenants.body.items[0].id}/users`)
      .expect(200);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('AUD: audit trail', () => {
    it('AUD-5: filters by the email of the person who acted, inside this GA only', async () => {
      const email = demoEmail(1, 'head');
      const head = await signIn(email);
      const list = async (query: Record<string, string | number>) =>
        (await head.get(`${API}/audit`).query(query).expect(200)).body;

      const exact = await list({ email, pageSize: 50 });
      expect(exact.total).toBeGreaterThan(0);
      for (const event of exact.items) expect(event.actor.email).toBe(email);

      // Part of an address, in any case, gives the same people
      const partial = await list({
        email: `  ${email.split('@')[0].toUpperCase()}@ `,
        pageSize: 50,
      });
      expect(partial.total).toBe(exact.total);
      const withAction = await list({ email, action: 'LOGIN', pageSize: 50 });
      expect(withAction.total).toBeGreaterThan(0);
      for (const event of withAction.items) expect(event.action).toBe('LOGIN');

      // The filter is a literal text, not a pattern
      expect((await list({ email: '.*' })).total).toBe(0);
      expect((await list({ email: 'nobody@nowhere' })).items).toEqual([]);

      // TEN-7: GA-2's people, and DLVN staff who appear in this log by role, cannot be found by email
      expect((await list({ email: demoEmail(2, 'head') })).total).toBe(0);
      expect(
        (await list({ action: 'CROSS_TENANT_READ' })).total,
      ).toBeGreaterThan(0);
      expect(
        (await list({ email: process.env.PLATFORM_ADMIN_EMAIL! })).total,
      ).toBe(0);

      await head.get(`${API}/audit`).query({ 'email[$ne]': 'x' }).expect(400);
      await head
        .get(`${API}/audit`)
        .query({ email: 'x'.repeat(255) })
        .expect(400);
    });

    it('AUD-5: filters by IP and by role, without exposing DLVN staff', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const list = async (query: Record<string, string | number>) =>
        (await head.get(`${API}/audit`).query(query).expect(200)).body;

      const [sample] = (await list({ action: 'LOGIN' })).items;
      const part = sample.ip.slice(-4);
      const byIp = await list({ ip: part, pageSize: 50 });
      expect(byIp.total).toBeGreaterThan(0);
      for (const event of byIp.items) expect(event.ip).toContain(part);
      expect((await list({ ip: '203.0.113.200' })).total).toBe(0);
      expect((await list({ ip: '.*' })).total).toBe(0);

      // DLVN staff rows carry an IP that this list hides; searching must not confirm it
      expect(
        (await list({ action: 'CROSS_TENANT_READ' })).total,
      ).toBeGreaterThan(0);
      expect((await list({ action: 'CROSS_TENANT_READ', ip: ':' })).total).toBe(
        0,
      );
      expect((await list({ action: 'CROSS_TENANT_READ', ip: '1' })).total).toBe(
        0,
      );

      const byRole = await list({ role: 'GAD', pageSize: 50 });
      expect(byRole.total).toBeGreaterThan(0);
      // The demo GA's two directors
      for (const event of byRole.items) {
        expect(event.actor.email).toBe(demoEmail(1, 'head'));
      }
      const both = await list({ role: 'GAD', action: 'LOGIN', ip: part });
      expect(both.total).toBeGreaterThan(0);
      expect((await list({ role: 'PLATFORM_ADMIN' })).total).toBe(0);
      await head.get(`${API}/audit`).query({ role: 'BOSS' }).expect(400);
      await head
        .get(`${API}/audit`)
        .query({ ip: 'x'.repeat(46) })
        .expect(400);
    });

    it('AUD-5: sorts by time in both directions, with stable pages', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const list = async (query: Record<string, string | number>) =>
        (await head.get(`${API}/audit`).query(query).expect(200)).body
          .items as { id: string; at: string }[];

      const newest = await list({ pageSize: 50 });
      expect(await list({ order: 'desc', pageSize: 50 })).toEqual(newest);
      const times = newest.map((event) => new Date(event.at).getTime());
      expect(times).toEqual([...times].sort((a, b) => b - a));

      const oldest = await list({ order: 'asc', pageSize: 50 });
      const oldTimes = oldest.map((event) => new Date(event.at).getTime());
      expect(oldTimes).toEqual([...oldTimes].sort((a, b) => a - b));
      expect(oldest[0].id).not.toBe(newest[0].id);

      const pages = [
        ...(await list({ order: 'asc', pageSize: 10 })),
        ...(await list({ order: 'asc', page: 2, pageSize: 10 })),
      ];
      expect(pages.map((event) => event.id)).toEqual(
        oldest.slice(0, 20).map((event) => event.id),
      );

      await head.get(`${API}/audit`).query({ order: 'sideways' }).expect(400);
    });

    it('UI-3: each audit line names who acted and on whom, inside the tenant only', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const email = 'audited.user@test.local';
      const invited = await head
        .post(`${API}/users/invite`)
        .send({
          email,
          name: 'Audited User',
          roles: ['ADMIN'],
          agentCode: freshCode(),
        })
        .expect(201);
      const list = async (query: Record<string, string>) =>
        (await head.get(`${API}/audit`).query(query).expect(200)).body.items;

      const created = (await list({ action: 'CREATE', entity: 'user' }))[0];
      expect(created.actor).toEqual({
        kind: 'user',
        name: 'Giám đốc GA 1',
        email: demoEmail(1, 'head'),
      });
      expect(created.target).toEqual({
        kind: 'user',
        name: 'Audited User',
        email,
      });

      await head.delete(`${API}/users/${invited.body.user.id}`).expect(204);
      const deleted = (await list({ action: 'DELETE', entity: 'user' }))[0];
      expect(deleted.target).toEqual({ kind: 'deleted' });

      // DLVN staff are shown by role: a GA must not learn their names (see TEN-6)
      const admin = await signIn(
        process.env.PLATFORM_ADMIN_EMAIL!,
        process.env.PLATFORM_ADMIN_PASSWORD!,
      );
      const tenants = await admin
        .get(`${API}/platform/tenants`)
        .query({ q: 'GA-HN' })
        .expect(200);
      await admin
        .get(`${API}/platform/tenants/${tenants.body.items[0].id}/users`)
        .expect(200);
      const read = (await list({ action: 'CROSS_TENANT_READ' }))[0];
      expect(read.actor).toEqual({ kind: 'platform' });
      expect(JSON.stringify(read)).not.toContain(
        process.env.PLATFORM_ADMIN_EMAIL!,
      );

      // TEN-3: another GA sees none of this
      const other = await signIn(demoEmail(2, 'head'));
      const otherItems = (
        await other.get(`${API}/audit`).query({ pageSize: 50 }).expect(200)
      ).body.items;
      expect(JSON.stringify(otherItems)).not.toContain(email);
      expect(JSON.stringify(otherItems)).not.toContain(demoEmail(1, 'head'));
    });
  });
});
