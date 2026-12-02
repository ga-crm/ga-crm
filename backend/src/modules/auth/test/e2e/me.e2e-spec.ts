import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * Section 17.2: GET /me and PATCH /me.
 * Split from backend/test/auth.e2e-spec.ts in G4 without changing a case.
 */
describe('The signed-in person (e2e)', () => {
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

  describe('authentication', () => {
    it('section 17.2: /me returns tenant, roles, permissions and reach', async () => {
      const agent = await signIn(demoEmail(1, 'um'));
      const { body } = await agent.get(`${API}/me`).expect(200);
      expect(body.tenant.gaCode).toBe('GA-HN');
      expect(body.roles).toEqual(['UM', 'FC']);
      expect(body.reach).toBe('DOWNLINE');
      expect(body.user.agentCode).toBe('00100003');
      // Open question 4 (14/11/2026): line managers also reassign leads within their line
      expect(body.permissions).toEqual(['imports.upload', 'ai.use', 'leads.assign_line']);
    });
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

    it('appearance follows the account across devices and is validated', async () => {
      const email = 'appearance@test.local';
      const device = await invite(email);

      const before = await device.get(`${API}/me`).expect(200);
      expect(before.body.appearance).toEqual({
        theme: 'light',
        accent: '#0057d2',
      });

      const appearance = { theme: 'midnight', accent: '#0f766e' };
      await device.patch(`${API}/me`).send({ appearance }).expect(204);

      const otherDevice = await signIn(email);
      const after = await otherDevice.get(`${API}/me`).expect(200);
      expect(after.body.appearance).toEqual(appearance);

      // Another user keeps their own appearance
      const fc = await signIn(demoEmail(1, 'fc'));
      expect((await fc.get(`${API}/me`)).body.appearance.theme).toBe('light');

      for (const invalid of [
        { theme: 'neon', accent: '#0057d2' },
        { theme: 'dark', accent: 'red' },
        { theme: 'dark' },
        { theme: 'dark', accent: '#0057d2', radius: 0 },
      ]) {
        await device
          .patch(`${API}/me`)
          .send({ appearance: invalid })
          .expect(400);
      }
    });
  });
});
