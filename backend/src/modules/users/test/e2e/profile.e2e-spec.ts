import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * PERM-4, ROLE-2 to ROLE-5, USER-2, USER-10, USER-12: editing accounts.
 * Split from backend/test/auth.e2e-spec.ts in G4 without changing a case.
 */
describe('User roles, agent codes and emails (e2e)', () => {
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
  // Decided 29/11/2026: every account of a GA carries an agent code (ROLE-2), so each invite gets one
  let codes = 0;
  const freshCode = () => `0019${String(++codes).padStart(4, '0')}`;

  beforeAll(async () => {
    app = await startApp();

    await seedDemoData(app, PASSWORD);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('RBAC and users', () => {
    it('PERM-4: the API enforces permissions regardless of the UI', async () => {
      const fc = await signIn(demoEmail(1, 'fc'));
      expect((await fc.get(`${API}/users`).expect(403)).body).toEqual({
        error: 'forbidden',
      });
      await fc.get(`${API}/permissions`).expect(403);
      await fc.get(`${API}/audit`).expect(403);
      await fc.get(`${API}/platform/tenants`).expect(403);

      // A line manager edits neither the users nor the matrix
      const um = await signIn(demoEmail(1, 'um'));
      await um.get(`${API}/users`).expect(403);
      await um.get(`${API}/permissions`).expect(403);

      // Decided 04/12/2026: Admin edits the permission matrix as the director does, but the GA
      // settings and the AI settings stay the director's
      const admin = await signIn(demoEmail(1, 'admin'));
      await admin.get(`${API}/users`).expect(200);
      await admin.get(`${API}/permissions`).expect(200);
      await admin.get(`${API}/settings`).expect(403);
      await admin.get(`${API}/ai/admin/settings`).expect(403);
    });

    it('ROLE-4: a non GA_HEAD cannot create or edit a GA_HEAD', async () => {
      const admin = await signIn(demoEmail(1, 'admin'));
      await admin
        .post(`${API}/users/invite`)
        .send({ email: 'head2@test.local', name: 'H', roles: ['GAD'] })
        .expect(403);

      const { body } = await admin
        .get(`${API}/users`)
        .query({ role: 'GAD' })
        .expect(200);
      await admin
        .patch(`${API}/users/${body.items[0].id}`)
        .send({ name: 'Changed' })
        .expect(403);
    });

    it('ROLE-3: PLATFORM_ADMIN cannot be assigned from inside a GA', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      await head
        .post(`${API}/users/invite`)
        .send({ email: 'pa@test.local', name: 'P', roles: ['PLATFORM_ADMIN'] })
        .expect(400);
    });

    it('ROLE-2 / DATA-1: agent roles need a code, unique per tenant, leading zeros kept', async () => {
      const head1 = await signIn(demoEmail(1, 'head'));
      const missing = await head1
        .post(`${API}/users/invite`)
        .send({ email: 'a@test.local', name: 'A', roles: ['FC'] })
        .expect(400);
      expect(missing.body.error).toBe('agent_code_required');

      const taken = await head1
        .post(`${API}/users/invite`)
        .send({
          email: 'b@test.local',
          name: 'B',
          roles: ['FC'],
          agentCode: '00100004',
        })
        .expect(409);
      expect(taken.body.error).toBe('agent_code_taken');

      const invited = await head1
        .post(`${API}/users/invite`)
        .send({
          email: 'code.in.ga1@test.local',
          name: 'C',
          roles: ['FC'],
          agentCode: '00900099',
          managerCode: '00100001',
        })
        .expect(201);
      expect(invited.body.user.agentCode).toBe('00900099');

      // The same code is free in another tenant
      const head2 = await signIn(demoEmail(2, 'head'));
      await head2
        .post(`${API}/users/invite`)
        .send({
          email: 'code.in.ga2@test.local',
          name: 'D',
          roles: ['FC'],
          agentCode: '00900099',
          managerCode: '00200001',
        })
        .expect(201);
    });

    it('USER-2: email is unique across the whole system', async () => {
      const head2 = await signIn(demoEmail(2, 'head'));
      const res = await head2
        .post(`${API}/users/invite`)
        .send({
          email: demoEmail(1, 'fc').toUpperCase(),
          name: 'E',
          roles: ['ADMIN'],
          agentCode: freshCode(),
        })
        .expect(409);
      expect(res.body.error).toBe('email_taken');
    });

    it('USER-12 / ROLE-5: self-disable and removing the last GA_HEAD are refused', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const me = (await head.get(`${API}/me`).expect(200)).body.user;

      for (const action of ['disable', 'archive']) {
        const self = await head
          .post(`${API}/users/${me.id}/${action}`)
          .expect(409);
        expect(self.body.error).toBe('cannot_disable_self');
      }

      // The GA's one director (decided 27/11/2026) cannot step down
      const demote = await head
        .patch(`${API}/users/${me.id}`)
        .send({ roles: ['ADMIN'] })
        .expect(409);
      expect(demote.body.error).toBe('last_ga_head');
    });

    it('USER-10: disabling applies immediately and deletes all sessions', async () => {
      const head = await signIn(demoEmail(2, 'head'));
      const invited = await head
        .post(`${API}/users/invite`)
        .send({ email: 'to.disable@test.local', name: 'T', roles: ['ADMIN'], agentCode: freshCode() })
        .expect(201);
      const accepted = request.agent(app.getHttpServer());
      await accepted
        .post(`${API}/invites/accept`)
        .send({
          token: inviteToken(invited.body.inviteUrl),
          password: PASSWORD,
        })
        .expect(201);
      await accepted.get(`${API}/me`).expect(200);

      await head
        .post(`${API}/users/${invited.body.user.id}/disable`)
        .expect(204);
      await accepted.get(`${API}/me`).expect(401);
      await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: 'to.disable@test.local', password: PASSWORD })
        .expect(401);
    });
  });
});
