import { createHash, randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const SECRET = 'hub-client-secret-for-tests-0123456789';
const CALLBACK = 'https://hub.test/auth/callback?from=crm';

/** Decided 22/12/2026 (owner): the marketing hub signs people in with their CRM account. */
describe('Signing in to the marketing hub (e2e)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const signIn = async (ga: number, key: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  type Agent = Awaited<ReturnType<typeof signIn>>;

  const pkce = () => {
    const codeVerifier = randomBytes(32).toString('base64url');
    return {
      codeVerifier,
      codeChallenge: createHash('sha256').update(codeVerifier).digest('base64url'),
    };
  };
  const begin = async (person: Agent) => {
    const { codeVerifier, codeChallenge } = pkce();
    const { body } = await person
      .post(`${API}/auth/hub/codes`)
      .send({ state: 'state-of-the-hub', codeChallenge })
      .expect(200);
    const url = new URL((body as { url: string }).url);
    return { url, codeVerifier, code: url.searchParams.get('code')! };
  };
  const exchange = (
    body: { code: string; codeVerifier: string },
    authorization = `Bearer ${SECRET}`,
  ) =>
    http()
      .post(`${API}/auth/hub/token`)
      .set('Authorization', authorization)
      .send({ code: body.code, codeVerifier: body.codeVerifier });

  beforeAll(async () => {
    process.env.HUB_CALLBACK_URL = CALLBACK;
    process.env.HUB_CLIENT_SECRET = SECRET;
    app = await startApp();
    await seedDemoData(app, PASSWORD);
  });

  afterAll(async () => {
    delete process.env.HUB_CALLBACK_URL;
    delete process.env.HUB_CLIENT_SECRET;
    await stopApp(app);
  });

  it('sends the person back to the configured address, and tells the hub who they are', async () => {
    const started = await begin(await signIn(1, 'fc'));
    expect(started.url.origin + started.url.pathname).toBe('https://hub.test/auth/callback');
    expect(started.url.searchParams.get('from')).toBe('crm');
    expect(started.url.searchParams.get('state')).toBe('state-of-the-hub');

    const { body } = await exchange(started).expect(200);
    expect(body).toMatchObject({ roles: ['FC'], ga: { id: expect.any(String), code: expect.any(String) } });
    // Exactly this: no email, phone or token goes to the hub
    expect(Object.keys(body as object).sort()).toEqual(['agentCode', 'ga', 'id', 'name', 'roles']);
  });

  it('AUD-2: the sign-in is in the audit trail, and the code is stored only as a hash', async () => {
    const started = await begin(await signIn(1, 'um'));
    const stored = await ownerDb().query('SELECT * FROM hub_sign_in_codes');
    expect(JSON.stringify(stored.rows)).not.toContain(started.code);
    const { body } = await exchange(started).expect(200);
    const { rows } = await ownerDb().query(
      `SELECT action FROM audit_events WHERE entity = 'hub' AND user_id = $1`,
      [(body as { id: string }).id],
    );
    expect(rows).toEqual([{ action: 'LOGIN' }]);
  });

  it('TEN-1: a person of another GA comes out with their own GA', async () => {
    const one = await exchange(await begin(await signIn(1, 'head'))).expect(200);
    const two = await exchange(await begin(await signIn(2, 'head'))).expect(200);
    expect(two.body.ga.id).not.toBe(one.body.ga.id);
  });

  it('a code works once', async () => {
    const started = await begin(await signIn(1, 'fc'));
    await exchange(started).expect(200);
    const again = await exchange(started).expect(400);
    expect(again.body.error).toBe('hub_code_invalid');
  });

  it('a wrong verifier is refused and spends the code', async () => {
    const started = await begin(await signIn(1, 'fc'));
    await exchange({ ...started, codeVerifier: pkce().codeVerifier }).expect(400);
    await exchange(started).expect(400);
  });

  it('a wrong or missing secret is refused and leaves the code usable', async () => {
    const started = await begin(await signIn(1, 'fc'));
    await exchange(started, 'Bearer wrong').expect(401);
    await exchange(started, '').expect(401);
    await exchange(started).expect(200);
  });

  it('a code older than a minute is refused', async () => {
    const started = await begin(await signIn(1, 'fc'));
    await ownerDb().query(`UPDATE hub_sign_in_codes SET expires_at = now() - interval '1 second'`);
    await exchange(started).expect(400);
  });

  it('an account disabled in between is refused', async () => {
    const started = await begin(await signIn(1, 'bm'));
    const email = demoEmail(1, 'bm');
    await ownerDb().query(`UPDATE users SET status = 'DISABLED' WHERE email = $1`, [email]);
    await exchange(started).expect(400);
    await ownerDb().query(`UPDATE users SET status = 'ACTIVE' WHERE email = $1`, [email]);
  });

  it('needs a signed-in person of a GA and well-formed input', async () => {
    const good = { state: 'state-of-the-hub', codeChallenge: pkce().codeChallenge };
    await http().post(`${API}/auth/hub/codes`).send(good).expect(401);
    const person = await signIn(1, 'fc');
    for (const bad of [{ ...good, state: 'short' }, { ...good, codeChallenge: 'x' }, { ...good, callback: 'https://evil.test' }]) {
      const { body } = await person.post(`${API}/auth/hub/codes`).send(bad).expect(400);
      expect(body.error).toBe('invalid_input');
    }
  });
});
