import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/** Section 4.2 + PERM-2: the GA director's permission matrix. Moved from auth.e2e-spec.ts in G4. */
describe('Permission matrix (e2e)', () => {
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

  describe('permission matrix', () => {
    it('section 23.2 #11: edits apply on the next request, are audited, and stay per tenant', async () => {
      const head1 = await signIn(demoEmail(1, 'head'));
      const um1 = await signIn(demoEmail(1, 'um'));
      const um2 = await signIn(demoEmail(2, 'um'));
      await um1.get(`${API}/audit`).expect(403);

      const { grants, catalog } = (
        await head1.get(`${API}/permissions`).expect(200)
      ).body as { grants: Record<string, string[]>; catalog: string[] };
      // Decided 13/12/2026: what opens the whole GA is not offered to other roles
      for (const wide of [
        'users.manage',
        'leads.manage',
        'reports.view_all',
        'imports.view_all',
        'imports.tenant_wide',
        'agents.edit_tree',
      ])
        expect(catalog).not.toContain(wide);
      await head1
        .put(`${API}/permissions`)
        .send({
          grants: {
            ...grants,
            UM: [...grants.UM, 'audit.view', 'users.manage'],
          },
        })
        .expect(204);

      await um1.get(`${API}/audit`).expect(200);
      await um2.get(`${API}/audit`).expect(403);
      // ...and a grant of it is dropped: only the GA director and Admin manage accounts
      await um1.get(`${API}/users`).expect(403);

      const audit = await head1
        .get(`${API}/audit`)
        .query({ action: 'PERMISSION_CHANGE' })
        .expect(200);
      expect(audit.body.items[0].meta.after.UM).toContain('audit.view');
      expect(audit.body.items[0].meta.after.UM).not.toContain('users.manage');

      await head1.put(`${API}/permissions`).send({ grants }).expect(204);
      await um1.get(`${API}/audit`).expect(403);
    });

    it('rejects unknown permissions', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const { grants } = (await head.get(`${API}/permissions`)).body;
      await head
        .put(`${API}/permissions`)
        .send({ grants: { ...grants, FC: ['root.all'] } })
        .expect(400);
    });
  });
});
