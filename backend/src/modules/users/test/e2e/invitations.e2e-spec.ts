import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * USER-1, USER-12, USER-14: inviting and withdrawing an invitation.
 * Split from backend/test/auth.e2e-spec.ts in G4 without changing a case.
 */
describe('Inviting users (e2e)', () => {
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
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('TEN: tenant isolation', () => {
    it('USER-1: the tenant cannot be chosen through the request body', async () => {
      const head1 = await signIn(demoEmail(1, 'head'));
      await head1
        .post(`${API}/users/invite`)
        .send({
          email: 'x@test.local',
          name: 'X',
          roles: ['ADMIN'],
          tenantId: '665f1c2e8a1b2c3d4e5f6a7b',
        })
        .expect(400);
    });
  });

  describe('RBAC and users', () => {
    it('USER-12: a pending user cannot be disabled; USER-14: revoke deletes it', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const invited = await head
        .post(`${API}/users/invite`)
        .send({ email: 'pending@test.local', name: 'P', roles: ['ADMIN'], agentCode: freshCode() })
        .expect(201);
      const id = invited.body.user.id;

      for (const action of ['disable', 'archive']) {
        expect(
          (await head.post(`${API}/users/${id}/${action}`).expect(409)).body
            .error,
        ).toBe('invite_pending');
      }
      await head.delete(`${API}/users/${id}`).expect(204);
      await head.get(`${API}/users/${id}`).expect(404);
      const revoked = await connection
        .collection('auditEvents')
        .findOne({ entity: 'user', entityId: id, action: 'DELETE' });
      expect(revoked?.meta).toMatchObject({
        email: 'pending@test.local',
        roles: ['ADMIN'],
        reason: 'invite_withdrawn',
      });
    });
  });
});
