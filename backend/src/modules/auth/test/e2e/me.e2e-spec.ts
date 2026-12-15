import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Permission } from '../../../../common/rbac.js';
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
      // Decided 04/12/2026: line managers no longer reassign leads by default (leads.assign_line)
      expect(body.permissions).toEqual(['imports.upload', 'ai.use']);
    });

    it('decided 04/12/2026: Admin sees the whole GA and holds every permission but the AI settings', async () => {
      const agent = await signIn(demoEmail(1, 'admin'));
      const { body } = await agent.get(`${API}/me`).expect(200);
      expect(body.roles).toEqual(['ADMIN']);
      expect(body.reach).toBe('TENANT');
      const sorted = (items: readonly string[]) =>
        [...items].sort((a, b) => a.localeCompare(b));
      expect(sorted(body.permissions as string[])).toEqual(
        sorted(
          Object.values(Permission).filter(
            (permission) => permission !== Permission.AiManage,
          ),
        ),
      );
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
        sidebar: 'navy',
      });

      // Decided 16/12/2026 (owner): the sidebar's layout A or B is part of it
      const appearance = {
        theme: 'midnight',
        accent: '#0f766e',
        sidebar: 'light',
      };
      await device.patch(`${API}/me`).send({ appearance }).expect(204);

      const otherDevice = await signIn(email);
      const after = await otherDevice.get(`${API}/me`).expect(200);
      expect(after.body.appearance).toEqual(appearance);

      // An older browser that sends no sidebar gets the navy one
      await device
        .patch(`${API}/me`)
        .send({ appearance: { theme: 'dark', accent: '#0f766e' } })
        .expect(204);
      expect((await device.get(`${API}/me`)).body.appearance.sidebar).toBe(
        'navy',
      );

      // Another user keeps their own appearance
      const fc = await signIn(demoEmail(1, 'fc'));
      expect((await fc.get(`${API}/me`)).body.appearance.theme).toBe('light');

      for (const invalid of [
        { theme: 'neon', accent: '#0057d2' },
        { theme: 'dark', accent: 'red' },
        { theme: 'dark' },
        { theme: 'dark', accent: '#0057d2', radius: 0 },
        { theme: 'dark', accent: '#0057d2', sidebar: 'pink' },
      ]) {
        await device
          .patch(`${API}/me`)
          .send({ appearance: invalid })
          .expect(400);
      }
    });
  });
});
