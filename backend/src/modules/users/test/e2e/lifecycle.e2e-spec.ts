import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/**
 * USER-6, USER-9 to USER-15: disabling, archiving, reactivating.
 * Split from backend/test/auth.e2e-spec.ts in G4 without changing a case.
 */
describe('User lifecycle (e2e)', () => {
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

  describe('user lifecycle (section 6.3)', () => {
    const PASSWORD_B = 'lifecycle-password-456';

    // These tests prove that old passwords fail; the failures must not lock this IP for later tests
    afterEach(() => connection.collection('loginAttempts').deleteMany({}));

    /** Invites, accepts and returns the new user's id with a signed-in client. */
    const activated = async (
      email: string,
      body: Record<string, unknown> = {},
      ga = 1,
    ) => {
      const head = await signIn(demoEmail(ga, 'head'));
      // Decided 27/11/2026: a new agent hangs under someone above them, here the GA's top agent
      const manager = body.agentCode ? { managerCode: `00${ga}00001` } : {};
      const invited = await head
        .post(`${API}/users/invite`)
        .send({
          email,
          name: 'Vòng đời',
          roles: ['ADMIN'],
          agentCode: freshCode(),
          ...manager,
          ...body,
        })
        .expect(201);
      const device = request.agent(app.getHttpServer());
      await device
        .post(`${API}/invites/accept`)
        .send({
          token: inviteToken(invited.body.inviteUrl),
          password: PASSWORD_B,
        })
        .expect(201);
      return { head, id: invited.body.user.id as string, device };
    };
    const storedUser = (id: string) =>
      connection.collection('users').findOne({ _id: id });

    it('USER-6 + test 8: the email is normalised, unique, audited, and the password still works', async () => {
      const { head, id, device } = await activated('old.address@test.local');

      const taken = await head
        .patch(`${API}/users/${id}`)
        .send({ email: demoEmail(2, 'fc').toUpperCase() })
        .expect(409);
      expect(taken.body.error).toBe('email_taken');
      await head
        .patch(`${API}/users/${id}`)
        .send({ email: 'not-an-email' })
        .expect(400);

      const { body } = await head
        .patch(`${API}/users/${id}`)
        .send({ email: '  New.Address@Test.Local ' })
        .expect(200);
      expect(body.email).toBe('new.address@test.local');
      await device.get(`${API}/me`).expect(200);
      await signIn('new.address@test.local', PASSWORD_B);
      await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: 'old.address@test.local', password: PASSWORD_B })
        .expect(401);

      const event = await connection
        .collection('auditEvents')
        .findOne({ entity: 'user', entityId: id, action: 'UPDATE' });
      expect(event?.meta.before.email).toBe('old.address@test.local');
      expect(event?.meta.after.email).toBe('new.address@test.local');
    });

    it('USER-10 + test 9: disabling wipes sessions and the password; data and history stay', async () => {
      const { head, id, device } = await activated('wiped@test.local');
      await head.post(`${API}/users/${id}/password-reset`).expect(200);

      await head.post(`${API}/users/${id}/disable`).expect(204);
      await device.get(`${API}/me`).expect(401);
      await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: 'wiped@test.local', password: PASSWORD_B })
        .expect(401);

      const user = await storedUser(id);
      expect(user?.status).toBe('DISABLED');
      expect(user?.passwordHash).toBeUndefined();
      const userId = user!._id;
      expect(
        await connection.collection('sessions').countDocuments({ userId }),
      ).toBe(0);
      expect(
        await connection
          .collection('passwordResets')
          .countDocuments({ userId }),
      ).toBe(0);
      // USER-10: the history the user made stays theirs
      expect(
        await connection.collection('auditEvents').countDocuments({ userId }),
      ).toBeGreaterThan(0);

      // USER-15: before and after, and a second call changes nothing
      const events = await connection
        .collection('auditEvents')
        .find({ entity: 'user', entityId: id, 'meta.after.status': 'DISABLED' })
        .toArray();
      expect(events).toHaveLength(1);
      expect(events[0].meta.before.status).toBe('ACTIVE');
      await head.post(`${API}/users/${id}/disable`).expect(204);
      expect(
        await connection.collection('auditEvents').countDocuments({
          entity: 'user',
          entityId: id,
          'meta.after.status': 'DISABLED',
        }),
      ).toBe(1);
    });

    it('USER-9 + USER-7: an archived user cannot sign in and leaves the default list', async () => {
      const { head, id, device } = await activated('leaving@test.local');

      await head
        .post(`${API}/users/${id}/archive`)
        .send({ reason: 'Nghỉ việc' })
        .expect(204);
      await device.get(`${API}/me`).expect(401);
      await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: 'leaving@test.local', password: PASSWORD_B })
        .expect(401);

      const all = (
        await head
          .get(`${API}/users`)
          .query({ pageSize: 50, q: 'leaving' })
          .expect(200)
      ).body;
      expect(all.total).toBe(0);
      const archived = (
        await head
          .get(`${API}/users`)
          .query({ status: 'ARCHIVED', q: 'leaving' })
          .expect(200)
      ).body;
      expect(archived.items).toHaveLength(1);
      expect(archived.items[0]).toMatchObject({
        status: 'ARCHIVED',
        archiveReason: 'Nghỉ việc',
      });
      expect(archived.items[0].archivedAt).toBeDefined();

      const event = await connection
        .collection('auditEvents')
        .findOne({ entity: 'user', entityId: id, action: 'ARCHIVE' });
      expect(event?.meta).toEqual({
        before: { status: 'ACTIVE' },
        after: { status: 'ARCHIVED' },
      });
      expect(JSON.stringify(event?.meta)).not.toContain('Nghỉ việc');

      // Password actions treat an archived user like a disabled one
      const reset = await head
        .post(`${API}/users/${id}/password-reset`)
        .expect(409);
      expect(reset.body.error).toBe('user_disabled');
    });

    it('USER-13 + test 7: archiving frees the agent code; reactivating needs it back', async () => {
      const code = '0099001';
      const { head, id } = await activated('code.holder@test.local', {
        roles: ['FC'],
        agentCode: code,
      });
      const clash = await head
        .post(`${API}/users/invite`)
        .send({
          email: 'code.next@test.local',
          name: 'N',
          roles: ['FC'],
          agentCode: code,
        })
        .expect(409);
      expect(clash.body.error).toBe('agent_code_taken');

      // A disabled user still holds the code
      await head.post(`${API}/users/${id}/disable`).expect(204);
      await head
        .post(`${API}/users/invite`)
        .send({
          email: 'code.next@test.local',
          name: 'N',
          roles: ['FC'],
          agentCode: code,
        })
        .expect(409);

      await head.post(`${API}/users/${id}/archive`).send({}).expect(204);
      await head
        .post(`${API}/users/invite`)
        .send({
          email: 'code.next@test.local',
          name: 'N',
          roles: ['FC'],
          agentCode: code,
        })
        .expect(201);

      const back = await head.post(`${API}/users/${id}/reactivate`).expect(409);
      expect(back.body.error).toBe('agent_code_taken');
      expect((await storedUser(id))?.status).toBe('ARCHIVED');
    });

    it('USER-11: reactivating returns the user to INVITED with a new invite and a new password', async () => {
      const { head, id } = await activated('coming.back@test.local');
      await head.post(`${API}/users/${id}/archive`).send({}).expect(204);

      const { body } = await head
        .post(`${API}/users/${id}/reactivate`)
        .expect(200);
      const user = await storedUser(id);
      expect(user?.status).toBe('INVITED');
      expect(user?.archivedAt).toBeUndefined();
      await http()
        .post(`${API}/auth/sign-in/email`)
        .send({ email: 'coming.back@test.local', password: PASSWORD_B })
        .expect(401);

      const NEW_PASSWORD = 'came-back-password-789';
      await http()
        .post(`${API}/invites/accept`)
        .send({ token: inviteToken(body.inviteUrl), password: NEW_PASSWORD })
        .expect(201);
      await signIn('coming.back@test.local', NEW_PASSWORD);

      // Only a user that is out of use comes back
      const active = await head
        .post(`${API}/users/${id}/reactivate`)
        .expect(409);
      expect(active.body.error).toBe('not_invited');
    });

    it('USER-14 + test 10: a user with history is never deleted, only archived', async () => {
      const { head, id } = await activated('has.history@test.local');
      await head.post(`${API}/users/${id}/disable`).expect(204);
      await head.post(`${API}/users/${id}/reactivate`).expect(200);

      // INVITED again, but they signed in before
      const refused = await head.delete(`${API}/users/${id}`).expect(409);
      expect(refused.body.error).toBe('user_has_history');
      await head.post(`${API}/users/${id}/archive`).send({}).expect(204);
      expect((await storedUser(id))?.status).toBe('ARCHIVED');
    });

    it('USER-12 + ROLE-4 + ROLE-5: GA_HEAD accounts and the last active GA_HEAD are protected', async () => {
      const ownHead = await signIn(demoEmail(2, 'head'));
      const me = (await ownHead.get(`${API}/me`).expect(200)).body.user;
      const admin = await signIn(demoEmail(2, 'admin'));
      for (const action of ['disable', 'archive', 'reactivate']) {
        await admin.post(`${API}/users/${me.id}/${action}`).expect(403);
      }

      // Decided 27/11/2026: nobody in the GA makes a director (the platform creates the one)
      const refused = await ownHead
        .post(`${API}/users/invite`)
        .send({ email: 'second.head@test.local', name: 'H', roles: ['GAD'] })
        .expect(403);
      expect(refused.body.error).toBe('director_by_platform');
      // A director may archive another director while one active director remains
      const second = await activated('second.head@test.local', {}, 2);
      await ownerDb().query(`UPDATE users SET roles = '{GAD}' WHERE id = $1`, [
        second.id,
      ]);
      await ownHead
        .post(`${API}/users/${second.id}/archive`)
        .send({})
        .expect(204);
      expect(
        await connection.collection('users').countDocuments({
          tenantId: (await storedUser(me.id))!.tenantId,
          roles: 'GAD',
          status: 'ACTIVE',
        }),
        // The GA's one director again
      ).toBe(1);
    });

    it('TEN-7: GA-1 gets 404 for every lifecycle action on a GA-2 user', async () => {
      const head1 = await signIn(demoEmail(1, 'head'));
      const head2 = await signIn(demoEmail(2, 'head'));
      const target = (
        await head2
          .get(`${API}/users`)
          .query({ q: demoEmail(2, 'admin') })
          .expect(200)
      ).body.items[0];
      for (const action of ['disable', 'archive', 'reactivate']) {
        await head1.post(`${API}/users/${target.id}/${action}`).expect(404);
      }
      await head1
        .patch(`${API}/users/${target.id}`)
        .send({ email: 'stolen@test.local' })
        .expect(404);
      expect((await storedUser(target.id))?.status).toBe('ACTIVE');
    });
  });
});
