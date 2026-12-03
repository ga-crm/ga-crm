import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * USER-16: POST /auth/password/change.
 * Split from backend/test/auth.e2e-spec.ts in G4 without changing a case.
 */
describe('Changing your own password (e2e)', () => {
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

  describe('personal settings', () => {
    const invite = async (email: string) => {
      const head = await signIn(demoEmail(1, 'head'));
      const { body } = await head
        .post(`${API}/users/invite`)
        .send({ email, name: 'Settings', roles: ['ADMIN'], agentCode: freshCode() })
        .expect(201);
      const agent = request.agent(app.getHttpServer());
      await agent
        .post(`${API}/invites/accept`)
        .send({ token: inviteToken(body.inviteUrl), password: PASSWORD })
        .expect(201);
      return agent;
    };

    it('changing the password checks the current one and signs out other devices', async () => {
      const email = 'change.password@test.local';
      const newPassword = 'another-password-1';
      const device = await invite(email);
      const otherDevice = await signIn(email);
      const url = `${API}/auth/password/change`;

      const wrong = await device
        .post(url)
        .send({ currentPassword: 'wrong-password', newPassword })
        .expect(400);
      expect(wrong.body.error).toBe('invalid_current_password');

      const same = await device
        .post(url)
        .send({ currentPassword: PASSWORD, newPassword: PASSWORD })
        .expect(400);
      expect(same.body.error).toBe('password_unchanged');

      await device
        .post(url)
        .send({ currentPassword: PASSWORD, newPassword: 'short' })
        .expect(400);
      await otherDevice.get(`${API}/me`).expect(200);

      await device
        .post(url)
        .send({ currentPassword: PASSWORD, newPassword })
        .expect(204);

      await device.get(`${API}/me`).expect(200);
      await otherDevice.get(`${API}/me`).expect(401);
      await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email, password: PASSWORD })
        .expect(401);
      await signIn(email, newPassword);
    });

    it('changing the password requires a session', async () => {
      await http()
        .post(`${API}/auth/password/change`)
        .send({ currentPassword: PASSWORD, newPassword: 'another-password-1' })
        .expect(401);
    });
  });
});
