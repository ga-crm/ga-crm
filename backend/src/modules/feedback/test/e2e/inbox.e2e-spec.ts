import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { drainOutbox } from '../../../../../test/support/outbox.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
type Agent = ReturnType<typeof request.agent>;
type Item = {
  id: string;
  kind: string;
  body: string;
  page: string | null;
  author: { name: string; agentCode: string | null };
  images: { id: string; width: number; height: number }[];
};

/** A screenshot with an EXIF block, as a phone would send it. */
const shot = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 30, g: 90, b: 160 } } })
    .png()
    .withExif({ IFD0: { Make: 'TestPhone', Copyright: 'GPS 21.0278,105.8342' } })
    .toBuffer();

/**
 * Decided 17/12/2026 (owner): every role of a GA sends feedback on the platform, with up to three
 * screenshots, named; only the GA director reads it, and is told of it.
 */
describe('Platform feedback (e2e)', () => {
  let app: INestApplication;
  let fc: Agent;
  let um: Agent;
  let admin: Agent;
  let director: Agent;
  let director2: Agent;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent.post(`${API}/auth/sign-in/email`).send({ email: demoEmail(ga, key), password: PASSWORD }).expect(200);
    return agent;
  };
  const send = (agent: Agent, fields: Record<string, string>, files: Buffer[] = []) => {
    const call = agent.post(`${API}/feedback`);
    for (const [name, value] of Object.entries(fields)) void call.field(name, value);
    files.forEach((bytes, index) => void call.attach('files', bytes, `anh-${index}.png`));
    return call;
  };
  const list = async (agent: Agent, query = '') => (await agent.get(`${API}/feedback${query}`).expect(200)).body as { items: Item[]; total: number };

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [fc, um, admin, director, director2] = await Promise.all([as('fc'), as('um'), as('admin'), as('head'), as('head', 2)]);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('any role sends feedback with screenshots; the director reads it, the sender named, and is told', async () => {
    const sent = await send(fc, { kind: 'IDEA', body: '  Cho lọc lead theo nguồn ngay trên trang chủ  ', page: '/leads' }, [
      await shot(3000, 1500),
      await shot(400, 300),
    ]).expect(201);
    await send(admin, { kind: 'BUG', body: 'Nút lưu bị che trên điện thoại' }).expect(201);
    await send(um, { kind: 'HARD_TO_USE', body: 'Khó tìm phần nhập file' }).expect(201);

    const { items, total } = await list(director);
    expect(total).toBe(3);
    const mine = items.find((item) => item.id === sent.body.id)!;
    expect(mine).toMatchObject({ kind: 'IDEA', body: 'Cho lọc lead theo nguồn ngay trên trang chủ', page: '/leads' });
    expect(mine.author.name).toBeTruthy();
    expect(mine.author.agentCode).toBe('00100004');
    expect(mine.images).toEqual([
      expect.objectContaining({ width: 2048, height: 1024 }),
      expect.objectContaining({ width: 400, height: 300 }),
    ]);
    expect(JSON.stringify(items)).not.toContain('t/');

    // Re-encoded as WebP, without the phone's metadata; a small copy for the list
    const full = await director.get(`${API}/feedback/${mine.id}/images/${mine.images[0].id}`).buffer(true).expect(200);
    expect(full.headers['content-type']).toBe('image/webp');
    const meta = await sharp(full.body as Buffer).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 2048 });
    expect(meta.exif).toBeUndefined();
    const small = await director.get(`${API}/feedback/${mine.id}/images/${mine.images[0].id}?size=small`).buffer(true).expect(200);
    expect(await sharp(small.body as Buffer).metadata()).toMatchObject({ width: 320 });

    expect((await list(director, '?kind=BUG')).items.map((item) => item.kind)).toEqual(['BUG']);

    await drainOutbox(app);
    const told = (await director.get(`${API}/notifications`).expect(200)).body.items as { type: string; link: string }[];
    expect(told.filter((item) => item.type === 'FEEDBACK_NEW')).toHaveLength(3);
    expect(told.find((item) => item.type === 'FEEDBACK_NEW')?.link).toBe('/feedback');

    const { rows } = await ownerDb().query<{ action: string; meta: { kind: string; images: number } }>(
      `SELECT action, meta FROM audit_events WHERE entity = 'feedback' AND entity_id = $1`,
      [mine.id],
    );
    expect(rows).toEqual([{ action: 'CREATE', meta: { kind: 'IDEA', images: 2 } }]);
  });

  it('only the GA director reads feedback', async () => {
    for (const agent of [fc, um, admin]) {
      await agent.get(`${API}/feedback`).expect(403);
    }
    const { items } = await list(director);
    const withImage = items.find((item) => item.images.length > 0)!;
    await admin.get(`${API}/feedback/${withImage.id}/images/${withImage.images[0].id}`).expect(403);
  });

  it('TEN-7: the director of GA-2 sees none of GA-1, not even a screenshot', async () => {
    expect((await list(director2)).total).toBe(0);
    const withImage = (await list(director)).items.find((item) => item.images.length > 0)!;
    await director2.get(`${API}/feedback/${withImage.id}/images/${withImage.images[0].id}`).expect(404);
  });

  it('refuses a wrong kind, empty or overlong text, a page elsewhere, a file that is no image and a fourth screenshot', async () => {
    const before = (await list(director)).total;
    const refused = async (call: request.Test, status: number, error: string) => {
      const response = await call.expect(status);
      expect(response.body.error).toBe(error);
    };
    await refused(send(um, { kind: 'PRAISE', body: 'Tốt' }), 400, 'invalid_input');
    await refused(send(um, { kind: 'IDEA', body: '   ' }), 400, 'invalid_input');
    await refused(send(um, { kind: 'IDEA', body: 'x'.repeat(2001) }), 400, 'invalid_input');
    await refused(send(um, { kind: 'IDEA', body: 'Tốt', page: 'https://example.com' }), 400, 'invalid_input');
    await refused(send(um, { kind: 'IDEA', body: 'Tốt', extra: '1' }), 400, 'invalid_input');
    await refused(send(um, { kind: 'IDEA', body: 'Tốt' }, [Buffer.from('%PDF-1.4 not an image')]), 415, 'image_type');
    const four = await Promise.all([1, 2, 3, 4].map(() => shot(20, 20)));
    await refused(send(um, { kind: 'IDEA', body: 'Tốt' }, four), 400, 'invalid_input');
    expect((await list(director)).total).toBe(before);
  });

  it('takes ten feedback a person in a day, then answers feedback_rate_limited with Retry-After', async () => {
    const pm = await as('bm');
    for (let index = 0; index < 10; index += 1) await send(pm, { kind: 'OTHER', body: `Góp ý ${index}` }).expect(201);
    const refused = await send(pm, { kind: 'OTHER', body: 'Thêm một' }).expect(429);
    expect(refused.body.error).toBe('feedback_rate_limited');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(86_000);
  });
});
