import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * USER-3, USER-4: /invites.
 * Split from backend/test/auth.e2e-spec.ts in G4 without changing a case.
 */
describe('Opening and accepting an invitation (e2e)', () => {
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

  describe('invitations', () => {
    it('USER-3 / USER-4: single use, activates and signs in; the old link dies on resend', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const invited = await head
        .post(`${API}/users/invite`)
        .send({ email: 'new.user@test.local', name: 'N', roles: ['ADMIN'], agentCode: freshCode() })
        .expect(201);
      const first = inviteToken(invited.body.inviteUrl);

      expect(
        await connection
          .collection('invitations')
          .countDocuments({ tokenHash: first }),
      ).toBe(0);

      const resent = await head
        .post(`${API}/users/${invited.body.user.id}/invite`)
        .expect(200);
      const second = inviteToken(resent.body.inviteUrl);
      expect(
        (await http().get(`${API}/invites/${first}`).expect(404)).body.error,
      ).toBe('invite_invalid');

      const info = await http().get(`${API}/invites/${second}`).expect(200);
      expect(info.body).toEqual({
        email: 'new.user@test.local',
        name: 'N',
        tenantName: 'Tổng đại lý khu vực Hà Nội',
      });

      await http()
        .post(`${API}/invites/accept`)
        .send({ token: second, password: 'short' })
        .expect(400);
      const agent = request.agent(app.getHttpServer());
      await agent
        .post(`${API}/invites/accept`)
        .send({ token: second, password: PASSWORD })
        .expect(201);
      await agent.get(`${API}/me`).expect(200);

      await http()
        .post(`${API}/invites/accept`)
        .send({ token: second, password: PASSWORD })
        .expect(404);
      expect(
        (
          await head
            .post(`${API}/users/${invited.body.user.id}/invite`)
            .expect(409)
        ).body.error,
      ).toBe('not_invited');
    });

    it('USER-3: an expired invite is rejected', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const invited = await head
        .post(`${API}/users/invite`)
        .send({ email: 'late@test.local', name: 'L', roles: ['ADMIN'], agentCode: freshCode() })
        .expect(201);
      await connection
        .collection('invitations')
        .updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      await http()
        .get(`${API}/invites/${inviteToken(invited.body.inviteUrl)}`)
        .expect(404);
    });
  });
});
