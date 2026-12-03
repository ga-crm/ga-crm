import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * USER-16: a password set by an administrator, reset links.
 * Split from backend/test/auth.e2e-spec.ts in G4 without changing a case.
 */
describe('Password actions of an administrator (e2e)', () => {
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

  describe('administrator password actions', () => {
    const OLD = PASSWORD;
    const NEW = 'set-by-admin-123';
    const signInStatus = (email: string, password: string) =>
      http().post(`${API}/auth/sign-in/email`).send({ email, password });
    const resetToken = (url: string) => url.split('/reset-password/')[1];

    /** An ACTIVE Marketing user in GA 1, signed in on its own device. */
    const activeUser = async (email: string) => {
      const head = await signIn(demoEmail(1, 'head'));
      const { body } = await head
        .post(`${API}/users/invite`)
        .send({ email, name: 'Managed', roles: ['ADMIN'], agentCode: freshCode() })
        .expect(201);
      const device = request.agent(app.getHttpServer());
      await device
        .post(`${API}/invites/accept`)
        .send({ token: inviteToken(body.inviteUrl), password: OLD })
        .expect(201);
      return { id: body.user.id as string, device };
    };

    it('an admin sets a password: the user is signed out and the old one stops working', async () => {
      const email = 'managed.set@test.local';
      const { id, device } = await activeUser(email);
      const admin = await signIn(demoEmail(1, 'admin'));

      await admin
        .post(`${API}/users/${id}/password`)
        .send({ password: 'short' })
        .expect(400);
      await admin
        .post(`${API}/users/${id}/password`)
        .send({ password: NEW })
        .expect(204);

      await device.get(`${API}/me`).expect(401);
      await signInStatus(email, OLD).expect(401);
      await signInStatus(email, NEW).expect(200);
    });

    it('PERM-4 / ROLE-4 / TEN-3: password actions follow the same access rules', async () => {
      const { id } = await activeUser('managed.access@test.local');
      const body = { password: NEW };

      const fc = await signIn(demoEmail(1, 'fc'));
      await fc.post(`${API}/users/${id}/password`).send(body).expect(403);
      await fc.post(`${API}/users/${id}/password-reset`).expect(403);

      // A plain admin cannot touch a GA_HEAD
      const admin = await signIn(demoEmail(1, 'admin'));
      const heads = await admin
        .get(`${API}/users`)
        .query({ role: 'GAD' })
        .expect(200);
      const headId = heads.body.items[0].id;
      await admin
        .post(`${API}/users/${headId}/password`)
        .send(body)
        .expect(403);
      await admin.post(`${API}/users/${headId}/password-reset`).expect(403);

      // Another GA's administrator sees nothing
      const otherGa = await signIn(demoEmail(2, 'admin'));
      await otherGa.post(`${API}/users/${id}/password`).send(body).expect(404);
      await otherGa.post(`${API}/users/${id}/password-reset`).expect(404);

      // Your own password needs the current-password check
      const self = (await admin.get(`${API}/me`)).body.user.id;
      const own = await admin
        .post(`${API}/users/${self}/password`)
        .send(body)
        .expect(409);
      expect(own.body.error).toBe('cannot_reset_self');
    });

    it('password actions apply only to active accounts', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const invited = await head
        .post(`${API}/users/invite`)
        .send({
          email: 'managed.pending@test.local',
          name: 'P',
          roles: ['ADMIN'],
          agentCode: freshCode(),
        })
        .expect(201);
      const pending = await head
        .post(`${API}/users/${invited.body.user.id}/password-reset`)
        .expect(409);
      expect(pending.body.error).toBe('invite_pending');

      const { id } = await activeUser('managed.disabled@test.local');
      await head.post(`${API}/users/${id}/disable`).expect(204);
      const disabled = await head
        .post(`${API}/users/${id}/password`)
        .send({ password: NEW })
        .expect(409);
      expect(disabled.body.error).toBe('user_disabled');
    });

    it('USER-16: a reset link is single use and only its hash is stored', async () => {
      const email = 'managed.link@test.local';
      const { id, device } = await activeUser(email);
      const admin = await signIn(demoEmail(1, 'admin'));

      const first = await admin
        .post(`${API}/users/${id}/password-reset`)
        .expect(200);
      const firstToken = resetToken(first.body.resetUrl);
      expect(
        await connection
          .collection('passwordResets')
          .countDocuments({ tokenHash: firstToken }),
      ).toBe(0);

      // A new link replaces the previous one; the old password still works until a link is used
      const second = await admin
        .post(`${API}/users/${id}/password-reset`)
        .expect(200);
      const token = resetToken(second.body.resetUrl);
      await http().get(`${API}/auth/password/reset/${firstToken}`).expect(404);
      await device.get(`${API}/me`).expect(200);

      const info = await http()
        .get(`${API}/auth/password/reset/${token}`)
        .expect(200);
      expect(info.body).toEqual({ email });

      await http()
        .post(`${API}/auth/password/reset`)
        .send({ token, password: 'short' })
        .expect(400);
      await http()
        .post(`${API}/auth/password/reset`)
        .send({ token, password: NEW })
        .expect(204);

      await device.get(`${API}/me`).expect(401);
      await signInStatus(email, OLD).expect(401);
      await signInStatus(email, NEW).expect(200);

      const reused = await http()
        .post(`${API}/auth/password/reset`)
        .send({ token, password: 'another-password-9' })
        .expect(404);
      expect(reused.body.error).toBe('invite_invalid');
    });

    it('USER-16: an expired link or a disabled user is refused', async () => {
      const { id } = await activeUser('managed.expired@test.local');
      const head = await signIn(demoEmail(1, 'head'));
      const url = `${API}/users/${id}/password-reset`;

      const late = await head.post(url).expect(200);
      await connection
        .collection('passwordResets')
        .updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      await http()
        .post(`${API}/auth/password/reset`)
        .send({ token: resetToken(late.body.resetUrl), password: NEW })
        .expect(404);

      const live = await head.post(url).expect(200);
      await head.post(`${API}/users/${id}/disable`).expect(204);
      await http()
        .post(`${API}/auth/password/reset`)
        .send({ token: resetToken(live.body.resetUrl), password: NEW })
        .expect(404);
    });

    it('a user who changes their own password invalidates a pending link', async () => {
      const { id, device } = await activeUser('managed.own@test.local');
      const head = await signIn(demoEmail(1, 'head'));
      const link = await head
        .post(`${API}/users/${id}/password-reset`)
        .expect(200);

      await device
        .post(`${API}/auth/password/change`)
        .send({ currentPassword: OLD, newPassword: NEW })
        .expect(204);
      await http()
        .get(`${API}/auth/password/reset/${resetToken(link.body.resetUrl)}`)
        .expect(404);
    });
  });
});
