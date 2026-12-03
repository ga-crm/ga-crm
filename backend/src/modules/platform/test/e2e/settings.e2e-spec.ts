import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { base32Decode, timeStep, totpAt } from '../../../../common/totp.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
type Agent = ReturnType<typeof request.agent>;

/** A code for the current step plus `ahead` (0 = now, 1 = the next 30 seconds). */
const codeFor = (secret: string, ahead = 0) =>
  totpAt(base32Decode(secret), timeStep(Date.now()) + ahead);

/**
 * USER-16: the platform-wide switches. Moved from auth's MFA suite in G4; the switch is tested
 * with MFA enforced, as there.
 */
describe('Platform settings (e2e)', () => {
  let app: INestApplication;
  let head: Agent;

  const signIn = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    const response = await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return { agent, body: response.body as Record<string, unknown> };
  };

  beforeAll(async () => {
    // This suite tests enforcement; the others run with it off (vitest.config.int.ts)
    process.env.MFA_ENFORCE = 'true';
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    // What the MFA cases left before this one ran: GA 1's head has MFA on and GA 1 requires
    // MFA of everyone (section 5.2)
    const { agent } = await signIn('head');
    const secret = (await agent.post(`${API}/auth/mfa/setup`).expect(200)).body
      .secret as string;
    await agent
      .post(`${API}/auth/mfa/enable`)
      .send({ code: codeFor(secret) })
      .expect(200);
    head = agent;
    const view = (await head.get(`${API}/settings`).expect(200)).body;
    await head
      .put(`${API}/settings`)
      .send({ version: view.version, security: { mfaForAll: true } })
      .expect(204);
  });

  afterAll(async () => {
    process.env.MFA_ENFORCE = 'false';
    await stopApp(app);
  });

  it('USER-16: the Platform Admin stops forcing MFA set-up for every GA; whoever has it on still enters the code', async () => {
    const audited = () =>
      connection.collection('auditEvents').countDocuments({
        entity: 'platform_settings',
        action: 'SETTINGS_CHANGE',
      });
    const platform = request.agent(app.getHttpServer());
    await platform
      .post(`${API}/auth/sign-in/email`)
      .send({
        email: process.env.PLATFORM_ADMIN_EMAIL!,
        password: process.env.PLATFORM_ADMIN_PASSWORD!,
      })
      .expect(200);
    // A privileged role itself: held at set-up until it has MFA
    const held = await platform.get(`${API}/platform/settings`).expect(403);
    expect(held.body.error).toBe('mfa_setup_required');
    const own = (await platform.post(`${API}/auth/mfa/setup`).expect(200)).body
      .secret as string;
    await platform
      .post(`${API}/auth/mfa/enable`)
      .send({ code: codeFor(own) })
      .expect(200);
    expect(
      (await platform.get(`${API}/platform/settings`).expect(200)).body,
    ).toEqual({ mfaEnforced: true });

    // PERM-4: a GA_HEAD reaches neither the value nor the switch
    await head.get(`${API}/platform/settings`).expect(403);
    await head
      .put(`${API}/platform/settings`)
      .send({ mfaEnforced: false })
      .expect(403);
    await platform.put(`${API}/platform/settings`).send({}).expect(400);

    await platform
      .put(`${API}/platform/settings`)
      .send({ mfaEnforced: false })
      .expect(204);
    expect(await audited()).toBe(1);
    // Saving the same value again changes nothing, so it leaves no second event
    await platform
      .put(`${API}/platform/settings`)
      .send({ mfaEnforced: false })
      .expect(204);
    expect(await audited()).toBe(1);

    // GA 2's admin, a privileged role that never set MFA up, is no longer held
    const { agent: admin2, body: admin2Me } = await signIn('admin', 2);
    expect(admin2Me.mfa).toEqual({
      enabled: false,
      required: false,
      setupRequired: false,
    });
    await admin2.get(`${API}/agents`).expect(200);
    // GA 1 requires MFA of everyone (above); the platform's switch is above that
    expect((await signIn('fc')).body.mfa).toEqual({
      enabled: false,
      required: false,
      setupRequired: false,
    });
    // GA 1's head has MFA on, so the code is still asked for
    expect((await signIn('head')).body).toEqual({ mfaRequired: true });

    // Back on: an open session is held from its next request
    await platform
      .put(`${API}/platform/settings`)
      .send({ mfaEnforced: true })
      .expect(204);
    expect(await audited()).toBe(2);
    const again = await admin2.get(`${API}/agents`).expect(403);
    expect(again.body.error).toBe('mfa_setup_required');
  });
});
