import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { withinOneMinuteWindow } from '../../../../../test/support/minute-window.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * USER-16 to USER-18: signing in and out, sessions, abuse protection.
 * Split from backend/test/auth.e2e-spec.ts in G4 without changing a case.
 */
describe('Sign-in and sessions (e2e)', () => {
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

  describe('authentication', () => {
    it('section 17.1: routes are private unless marked public', async () => {
      await http().get(`${API}/health`).expect(200);
      const res = await http().get(`${API}/me`).expect(401);
      expect(res.body).toEqual({ error: 'unauthenticated' });
      await http().get(`${API}/users`).expect(401);
    });

    it('USER-16: wrong password and unknown email look identical and are audited', async () => {
      const wrong = await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: demoEmail(1, 'fc'), password: 'wrong-password' })
        .expect(401);
      const unknown = await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: 'nobody@test.local', password: 'wrong-password' })
        .expect(401);
      expect(wrong.body).toEqual({ error: 'invalid_credentials' });
      expect(unknown.body).toEqual(wrong.body);
      expect(
        await connection
          .collection('auditEvents')
          .countDocuments({ action: 'LOGIN_FAILED' }),
      ).toBeGreaterThanOrEqual(2);
    });

    it('rejects operator injection in sign-in with invalid_input and issues', async () => {
      const res = await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: { $gt: '' }, password: { $gt: '' } })
        .expect(400);
      expect(res.body.error).toBe('invalid_input');
      expect(
        res.body.issues.map((issue: { path: string }) => issue.path),
      ).toContain('email');
    });

    it('USER-17: the session cookie is HTTP-only and only its hash is stored', async () => {
      const res = await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: demoEmail(1, 'fc'), password: PASSWORD })
        .expect(200);
      const cookie = res.get('Set-Cookie')![0];
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);

      const token = decodeURIComponent(cookie.split(';')[0].split('=')[1]);
      expect(
        await connection
          .collection('sessions')
          .countDocuments({ tokenHash: token }),
      ).toBe(0);
    });

    it('sign-out ends the session', async () => {
      const agent = await signIn(demoEmail(1, 'fc'));
      await agent.post(`${API}/auth/sign-out`).expect(204);
      await agent.get(`${API}/me`).expect(401);
    });

    it('USER-18: mutating requests from a foreign origin are refused', async () => {
      await http()
        .post(`${API}/auth/sign-in/email`)
        .set('Origin', 'https://evil.example')
        .send({ email: demoEmail(1, 'fc'), password: PASSWORD })
        .expect(403);
    });
  });

  it('The account switcher is off unless DEV_ACCOUNT_SWITCHER=true: its routes answer 404', async () => {
    await request(app.getHttpServer()).get(`${API}/dev/accounts`).expect(404);
    await request(app.getHttpServer())
      .post(`${API}/dev/switch`)
      .send({ userId: '01960000-0000-7000-8000-000000000000' })
      .expect(404);
  });

  describe('abuse protection', () => {
    const attempt = (email: string, password: string) =>
      http().post(`${API}/auth/sign-in/email`).send({ email, password });
    const clearMinuteWindows = () =>
      connection
        .collection('loginAttempts')
        .deleteMany({ _id: /^acct:/ as never });

    afterAll(() => connection.collection('loginAttempts').deleteMany({}));

    it('USER-16: failed attempts per account are limited; correct sign-ins are not', async () => {
      await clearMinuteWindows();
      const email = demoEmail(1, 'bm');
      for (let i = 0; i < 8; i++) await attempt(email, PASSWORD).expect(200);

      // The 6 failures must land in one minute window, or the 6th starts a new count
      await withinOneMinuteWindow();
      for (let i = 0; i < 5; i++)
        await attempt(email, 'wrong-password').expect(401);
      const limited = await attempt(email, 'wrong-password').expect(429);
      expect(limited.body).toEqual({ error: 'rate_limited' });
      expect(Number(limited.get('Retry-After'))).toBeGreaterThan(0);
      await clearMinuteWindows();
    });

    it('section 22.4: repeated failures lock an account, and unknown accounts look the same', async () => {
      const known = demoEmail(1, 'um');
      const unknown = 'nobody.lock@test.local';
      for (const email of [known, unknown]) {
        for (let i = 0; i < 10; i++) {
          await attempt(email, 'wrong-password').expect(401);
          await clearMinuteWindows();
        }
        const locked = await attempt(email, 'wrong-password').expect(429);
        expect(locked.body).toEqual({ error: 'rate_limited' });
      }
      // Even the right password is refused during the lock
      await attempt(known, PASSWORD).expect(429);

      await connection
        .collection('loginAttempts')
        .updateMany(
          { _id: /^lock:/ as never },
          { $set: { lockedUntil: new Date(0) } },
        );
      await attempt(known, PASSWORD).expect(200);
      // A success clears the failure run
      for (let i = 0; i < 5; i++)
        await attempt(known, 'wrong-password').expect(401);
      await clearMinuteWindows();
      await attempt(known, PASSWORD).expect(200);
    });

    it('section 22.4: a lock binds to the IP, so an attacker cannot lock out the real user', async () => {
      const express = app.getHttpAdapter().getInstance() as {
        set(name: string, value: unknown): void;
      };
      const email = demoEmail(2, 'bm');
      const from = (ip: string, password: string) =>
        attempt(email, password).set('X-Forwarded-For', ip);

      // Not behind a proxy: a forged header must not change the client's IP
      for (let i = 0; i < 10; i++) {
        await from(`198.51.100.${i}`, 'wrong-password').expect(401);
        await clearMinuteWindows();
      }
      await from('198.51.100.200', PASSWORD).expect(429);
      await connection
        .collection('loginAttempts')
        .deleteMany({ _id: /^lock:/ as never });

      express.set('trust proxy', 1);
      try {
        for (let i = 0; i < 10; i++) {
          await from('203.0.113.9', 'wrong-password').expect(401);
          await clearMinuteWindows();
        }
        await from('203.0.113.9', PASSWORD).expect(429);
        await from('203.0.113.10', PASSWORD).expect(200);
      } finally {
        express.set('trust proxy', 0);
        await clearMinuteWindows();
      }
    });

    it('section 22.4: an IPv6 /64 counts as one client, so rotating addresses inside it does not reset the lock', async () => {
      const express = app.getHttpAdapter().getInstance() as {
        set(name: string, value: unknown): void;
      };
      const email = demoEmail(2, 'um');
      const from = (ip: string, password: string) =>
        attempt(email, password).set('X-Forwarded-For', ip);
      express.set('trust proxy', 1);
      try {
        for (let i = 1; i <= 10; i++) {
          await from(`2001:db8:5:6::${i.toString(16)}`, 'wrong-password').expect(
            401,
          );
          await clearMinuteWindows();
        }
        await from('2001:db8:5:6:ffff::1', PASSWORD).expect(429);
        await from('2001:db8:5:7::1', PASSWORD).expect(200);
      } finally {
        express.set('trust proxy', 0);
        await connection
          .collection('loginAttempts')
          .deleteMany({ _id: /^(lock|acct):/ as never });
      }
    });

    it('ROLE-4: a link made before a role change no longer works', async () => {
      const head = await signIn(demoEmail(2, 'head'));
      const email = 'kept.link@test.local';
      const invited = await head
        .post(`${API}/users/invite`)
        .send({ email, name: 'Kept', roles: ['ADMIN'], agentCode: freshCode() })
        .expect(201);
      const id = invited.body.user.id as string;
      const kept = inviteToken(invited.body.inviteUrl);

      await head
        .patch(`${API}/users/${id}`)
        .send({ roles: ['FC'], agentCode: '00200098', managerCode: '00200001' })
        .expect(200);
      await http()
        .post(`${API}/invites/accept`)
        .send({ token: kept, password: PASSWORD })
        .expect(404);

      const resent = await head.post(`${API}/users/${id}/invite`).expect(200);
      await http()
        .post(`${API}/invites/accept`)
        .send({ token: inviteToken(resent.body.inviteUrl), password: PASSWORD })
        .expect(201);

      const reset = await head
        .post(`${API}/users/${id}/password-reset`)
        .expect(200);
      await head
        .patch(`${API}/users/${id}`)
        .send({ roles: ['ADMIN'] })
        .expect(200);
      await http()
        .post(`${API}/auth/password/reset`)
        .send({
          token: reset.body.resetUrl.split('/reset-password/')[1],
          password: PASSWORD,
        })
        .expect(404);
    });

    it('users.manage cannot widen its own access', async () => {
      const email = demoEmail(2, 'admin');
      const admin = await signIn(email);
      const me = (await admin.get(`${API}/me`).expect(200)).body.user;
      const refused = await admin
        .patch(`${API}/users/${me.id}`)
        .send({ roles: ['ADMIN', 'FC'], agentCode: '00200099' })
        .expect(403);
      expect(refused.body).toEqual({ error: 'forbidden' });
      await admin
        .patch(`${API}/users/${me.id}`)
        .send({ name: 'Admin renamed' })
        .expect(200);
    });

    it('an empty permissions request cannot wipe every grant', async () => {
      const head = await signIn(demoEmail(2, 'head'));
      await head.put(`${API}/permissions`).send({}).expect(400);
    });

    it('a made-up link is refused before any password hashing', async () => {
      const started = Date.now();
      await http()
        .post(`${API}/auth/password/reset`)
        .send({ token: 'x'.repeat(43), password: PASSWORD })
        .expect(404);
      await http()
        .post(`${API}/invites/accept`)
        .send({ token: 'x'.repeat(43), password: PASSWORD })
        .expect(404);
      expect(Date.now() - started).toBeLessThan(100);
    });

    it('USER-18: refuses cross-site requests however the browser labels them', async () => {
      const post = () =>
        http()
          .post(`${API}/auth/sign-in/email`)
          .send({ email: demoEmail(1, 'fc'), password: PASSWORD });
      await post().set('Origin', 'null').expect(403);
      await post().set('Sec-Fetch-Site', 'cross-site').expect(403);
      await post().set('Sec-Fetch-Site', 'same-site').expect(403);
      await post().set('Origin', process.env.APP_URL!).expect(200);
    });

    it('never answers another origin with CORS permission', async () => {
      const res = await http()
        .get(`${API}/health`)
        .set('Origin', 'https://evil.example');
      expect(res.get('Access-Control-Allow-Origin')).toBeUndefined();
    });

    it('responses are not cacheable and reveal no framework', async () => {
      const agent = await signIn(demoEmail(1, 'fc'));
      const res = await agent.get(`${API}/me`).expect(200);
      expect(res.get('Cache-Control')).toBe('no-store');
      expect(res.get('X-Powered-By')).toBeUndefined();
      expect(res.get('X-Content-Type-Options')).toBe('nosniff');
    });

    it('sessions: signing in again replaces the old one; the count per user is capped', async () => {
      const email = demoEmail(1, 'um');
      const count = async () => {
        const users = await connection.collection('users').findOne({ email });
        return connection
          .collection('sessions')
          .countDocuments({ userId: users!._id });
      };
      await connection.collection('sessions').deleteMany({});

      const agent = request.agent(app.getHttpServer());
      await agent
        .post(`${API}/auth/sign-in/email`)
        .send({ email, password: PASSWORD })
        .expect(200);
      await agent
        .post(`${API}/auth/sign-in/email`)
        .send({ email, password: PASSWORD })
        .expect(200);
      expect(await count()).toBe(1);

      for (let i = 0; i < 12; i++) await attempt(email, PASSWORD).expect(200);
      expect(await count()).toBeLessThanOrEqual(10);
    });

    it('sessions: renewal cannot pass the absolute limit', async () => {
      const email = demoEmail(1, 'admin');
      const agent = await signIn(email);
      const user = await connection.collection('users').findOne({ email });
      const absolute = new Date(Date.now() + 2 * 86_400_000);
      await connection.collection('sessions').updateMany(
        { userId: user!._id },
        {
          $set: {
            expiresAt: new Date(Date.now() + 3_600_000),
            absoluteExpiresAt: absolute,
          },
        },
      );
      await agent.get(`${API}/me`).expect(200);
      const session = await connection
        .collection('sessions')
        .findOne({ userId: user!._id });
      expect(session!.expiresAt.getTime()).toBeLessThanOrEqual(
        absolute.getTime(),
      );
      expect(session!.expiresAt.getTime()).toBeGreaterThan(
        Date.now() + 3_600_000,
      );
    });

    it('sign-out-others ends other devices and keeps this one', async () => {
      const email = demoEmail(1, 'admin');
      const here = await signIn(email);
      const there = await signIn(email);
      await here.post(`${API}/auth/sign-out-others`).expect(204);
      await here.get(`${API}/me`).expect(200);
      await there.get(`${API}/me`).expect(401);
    });

    it('USER-4: weak passwords are refused everywhere, without using up the link', async () => {
      const head = await signIn(demoEmail(1, 'head'));
      const email = 'weak.password@test.local';
      const invited = await head
        .post(`${API}/users/invite`)
        .send({ email, name: 'Weak', roles: ['ADMIN'], agentCode: freshCode() })
        .expect(201);
      const token = inviteToken(invited.body.inviteUrl);

      const weak = await http()
        .post(`${API}/invites/accept`)
        .send({ token, password: '12345678' })
        .expect(400);
      expect(weak.body.error).toBe('password_too_weak');
      await http()
        .post(`${API}/invites/accept`)
        .send({ token, password: 'xx-weak.password-99' })
        .expect(400);

      const agent = request.agent(app.getHttpServer());
      await agent
        .post(`${API}/invites/accept`)
        .send({ token, password: PASSWORD })
        .expect(201);
      await agent
        .post(`${API}/auth/password/change`)
        .send({ currentPassword: PASSWORD, newPassword: 'password123' })
        .expect(400);
      await head
        .post(`${API}/users/${invited.body.user.id}/password`)
        .send({ password: 'password123' })
        .expect(400);
    });

    it('limits what a client can make the server store or parse', async () => {
      const agent = http()
        .post(`${API}/auth/sign-in/email`)
        .set('User-Agent', 'x'.repeat(5000))
        .send({ email: 'long.agent@test.local', password: 'wrong-password' });
      await agent.expect(401);
      const event = await connection
        .collection('auditEvents')
        .find({ action: 'LOGIN_FAILED' })
        .sort({ at: -1 })
        .limit(1)
        .next();
      expect(event!.userAgent.length).toBeLessThanOrEqual(256);

      const big = await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: 'a@test.local', password: 'x'.repeat(200_000) })
        .expect(413);
      expect(big.body).toEqual({ error: 'invalid_input' });
    });
  });
});
