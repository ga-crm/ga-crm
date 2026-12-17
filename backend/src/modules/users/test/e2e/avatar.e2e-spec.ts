import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';

/** A photo of `width` x `height`, as a phone would send it. */
const photo = (width: number, height: number) =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 30, g: 120, b: 200 },
    },
  })
    .jpeg()
    .withMetadata({ exif: { IFD0: { Copyright: 'GPS test' } } })
    .toBuffer();

/** Decided 18/12/2026 (owner): each person sets their own round photo. */
describe('Users: avatar (e2e)', () => {
  let app: INestApplication;

  const signIn = async (email: string, password = PASSWORD) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email, password })
      .expect(200);
    return agent;
  };
  type Agent = Awaited<ReturnType<typeof signIn>>;
  const me = async (agent: Agent) =>
    (await agent.get(`${API}/me`).expect(200)).body.user as {
      id: string;
      avatarAt: string | null;
    };
  const bytesOf = (res: request.Response) => res.body as Buffer;
  const binary = (
    res: request.Response,
    done: (error: Error | null, body: Buffer) => void,
  ) => {
    const chunks: Buffer[] = [];
    res.on('data', (chunk: Buffer) => chunks.push(chunk));
    res.on('end', () => done(null, Buffer.concat(chunks)));
  };

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('a person sets their photo: a 256 px WebP square without metadata, seen by the GA, audited', async () => {
    const fc = await signIn(demoEmail(1, 'fc'));
    expect((await me(fc)).avatarAt).toBeNull();

    await fc
      .put(`${API}/users/me/avatar`)
      .attach('file', await photo(1200, 800), 'anh.jpg')
      .expect(204);
    const { id, avatarAt } = await me(fc);
    expect(avatarAt).not.toBeNull();

    // A colleague of the GA sees it, whatever their role
    const um = await signIn(demoEmail(1, 'um'));
    const res = await um
      .get(`${API}/users/${id}/avatar`)
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(res.headers['content-type']).toBe('image/webp');
    const info = await sharp(bytesOf(res)).metadata();
    expect(info).toMatchObject({ format: 'webp', width: 256, height: 256 });
    expect(info.exif).toBeUndefined();

    const { rows } = await ownerDb().query<{ meta: Record<string, unknown> }>(
      `SELECT meta FROM audit_events WHERE entity = 'user' AND entity_id = $1 AND action = 'UPDATE'`,
      [id],
    );
    expect(rows).toEqual([{ meta: { fields: ['avatar'], removed: false } }]);
  });

  it('a new photo replaces the old one; removing it leaves none', async () => {
    const um = await signIn(demoEmail(1, 'um'));
    await um
      .put(`${API}/users/me/avatar`)
      .attach('file', await photo(300, 300), 'a.jpg')
      .expect(204);
    const first = (await me(um)).avatarAt;
    await um
      .put(`${API}/users/me/avatar`)
      .attach('file', await photo(500, 300), 'b.jpg')
      .expect(204);
    const second = await me(um);
    expect(second.avatarAt).not.toBe(first);
    const { rows } = await ownerDb().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM users WHERE id = $1 AND avatar_key LIKE '%/avatars/' || id || '/%'`,
      [second.id],
    );
    expect(rows[0].n).toBe(1);

    await um.delete(`${API}/users/me/avatar`).expect(204);
    expect((await me(um)).avatarAt).toBeNull();
    await um.get(`${API}/users/${second.id}/avatar`).expect(404);
  });

  it('refuses what is not a photo, and a photo too large', async () => {
    const bm = await signIn(demoEmail(1, 'bm'));
    const text = await bm
      .put(`${API}/users/me/avatar`)
      .attach(
        'file',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
        'anh.png',
      )
      .expect(415);
    expect(text.body).toEqual({ error: 'image_type' });
    const large = await bm
      .put(`${API}/users/me/avatar`)
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1, 0xff), 'to.jpg')
      .expect(413);
    expect(large.body).toEqual({ error: 'image_too_large' });
  });

  it('TEN-7: another GA does not see the photo; platform staff have none', async () => {
    const head = await signIn(demoEmail(1, 'head'));
    await head
      .put(`${API}/users/me/avatar`)
      .attach('file', await photo(400, 400), 'a.jpg')
      .expect(204);
    const { id } = await me(head);
    const head2 = await signIn(demoEmail(2, 'head'));
    await head2.get(`${API}/users/${id}/avatar`).expect(404);

    const platform = await signIn(
      process.env.PLATFORM_ADMIN_EMAIL!,
      process.env.PLATFORM_ADMIN_PASSWORD!,
    );
    await platform
      .put(`${API}/users/me/avatar`)
      .attach('file', await photo(100, 100), 'a.jpg')
      .expect(403);
  });
});
