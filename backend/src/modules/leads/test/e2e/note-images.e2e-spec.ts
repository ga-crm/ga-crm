import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { DiskSpace } from '../../../../core/storage/disk-space.js';
import { reserveUpload } from '../../note-images/image-processing.util.js';
import { LeadNoteImagesJob } from '../../note-images/lead-note-images.job.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;
type Detail = { interactions: { id: string; note: string; images: { id: string; width: number; height: number }[] }[] };

/** A photo of `width` x `height` with an EXIF block, as a phone would send it. */
const photo = (width: number, height: number, hue = 120) =>
  sharp({ create: { width, height, channels: 3, background: { r: hue, g: 80, b: 40 } } })
    .jpeg()
    .withExif({ IFD0: { Make: 'TestPhone', Copyright: 'GPS 21.0278,105.8342' } })
    .toBuffer();

/**
 * Decided 17/12/2026 (owner): images on a lead's notes. JPEG, PNG or WebP only, re-encoded by the
 * API without metadata; only who writes the notes uploads, only who reads them sees; limits per
 * note, per lead and per person; an image goes with its note and its lead.
 */
describe('Lead note images (e2e)', () => {
  let app: INestApplication;
  let fc: Agent;
  let director: Agent;
  let bm: Agent;
  let admin: Agent;
  let director2: Agent;
  let phones = 0;
  let tenantId: string;
  let fcUserId: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent.post(`${API}/auth/sign-in/email`).send({ email: demoEmail(ga, key), password: PASSWORD }).expect(200);
    return agent;
  };
  const lead = async (name: string) => {
    phones += 1;
    return (
      await admin
        .post(`${API}/leads`)
        .send({ fullName: name, phone: `09150000${String(phones).padStart(2, '0')}`, source: 'Facebook', assignedAgentCode: FC })
        .expect(201)
    ).body.id as string;
  };
  const upload = (agent: Agent, leadId: string, bytes: Buffer, name = 'anh.jpg') =>
    agent.post(`${API}/leads/${leadId}/images`).attach('file', bytes, name);
  const detail = async (agent: Agent, leadId: string) => (await agent.get(`${API}/leads/${leadId}`).expect(200)).body as Detail;
  const count = async (where: string, params: unknown[]) =>
    Number((await ownerDb().query<{ n: string }>(`SELECT count(*) AS n FROM lead_note_images WHERE ${where}`, params)).rows[0].n);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [fc, director, bm, admin, director2] = await Promise.all([as('fc'), as('head'), as('bm'), as('admin'), as('head', 2)]);
    const { rows } = await ownerDb().query<{ id: string; tenant_id: string }>(`SELECT id, tenant_id FROM users WHERE email = $1`, [demoEmail(1, 'fc')]);
    fcUserId = rows[0].id;
    tenantId = rows[0].tenant_id;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('re-encodes an upload as WebP, at most 2048 px, without its metadata; the same photo waits once', async () => {
    const id = await lead('[Ảnh] Chị Hoa');
    const bytes = await photo(3000, 1500);
    const first = await upload(fc, id, bytes).expect(201);
    expect(first.body).toMatchObject({ width: 2048, height: 1024 });
    const again = await upload(fc, id, bytes).expect(201);
    expect(again.body.id).toBe(first.body.id);

    const full = await fc.get(`${API}/leads/${id}/images/${first.body.id}`).buffer(true).expect(200);
    expect(full.headers['content-type']).toBe('image/webp');
    expect(full.headers['cache-control']).toContain('private');
    const meta = await sharp(full.body as Buffer).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 2048, height: 1024 });
    expect(meta.exif).toBeUndefined();
    const small = await fc.get(`${API}/leads/${id}/images/${first.body.id}?size=small`).buffer(true).expect(200);
    expect(await sharp(small.body as Buffer).metadata()).toMatchObject({ width: 320, height: 160 });
  });

  it('a note carries its images; who reads the notes sees them, a waiting one only its uploader', async () => {
    const id = await lead('[Ảnh] Anh Bình');
    const a = (await upload(fc, id, await photo(800, 600, 10)).expect(201)).body.id as string;
    const b = (await upload(fc, id, await photo(600, 800, 20), 'b.png').expect(201)).body.id as string;
    // Waiting: the uploader only
    await director.get(`${API}/leads/${id}/images/${a}`).expect(404);
    await fc.post(`${API}/leads/${id}/notes`).send({ body: 'Gặp khách, chụp tờ rơi', imageIds: [a] }).expect(201);
    await fc.post(`${API}/leads/${id}/activities`).send({ type: 'MEETING', note: 'Gặp mặt', imageIds: [b] }).expect(201);
    const notes = (await detail(fc, id)).interactions;
    expect(notes.find((note) => note.note === 'Gặp khách, chụp tờ rơi')?.images).toEqual([{ id: a, width: 800, height: 600 }]);
    expect(notes.find((note) => note.note === 'Gặp mặt')?.images.map((image) => image.id)).toEqual([b]);
    // The director and, since 17/12/2026, the agent's line manager read the care log; another GA sees nothing (TEN-7)
    await director.get(`${API}/leads/${id}/images/${a}?size=small`).expect(200);
    await bm.get(`${API}/leads/${id}/images/${a}`).expect(200);
    await director2.get(`${API}/leads/${id}/images/${a}`).expect(404);
    // An image already on a note, or one of another lead, refuses the whole note
    await fc.post(`${API}/leads/${id}/notes`).send({ body: 'Lần nữa', imageIds: [a] }).expect(400);
    const other = await lead('[Ảnh] Lead khác');
    const c = (await upload(fc, other, await photo(400, 300, 30)).expect(201)).body.id as string;
    await fc.post(`${API}/leads/${id}/notes`).send({ body: 'Ảnh lead khác', imageIds: [c] }).expect(400);
    await fc
      .post(`${API}/leads/${id}/notes`)
      .send({ body: 'Quá 5 ảnh', imageIds: Array.from({ length: 6 }, () => c) })
      .expect(400);
    expect((await detail(fc, id)).interactions.some((note) => note.note === 'Lần nữa' || note.note === 'Ảnh lead khác')).toBe(false);
  });

  it('refuses what is not a usable image, and who does not write the notes', async () => {
    const id = await lead('[Ảnh] Cô Lan');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect((await upload(fc, id, svg, 'anh.svg').expect(415)).body.error).toBe('image_type');
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
    expect((await upload(fc, id, broken).expect(422)).body.error).toBe('image_unreadable');
    const huge = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(5 * 1024 * 1024 + 10, 7)]);
    expect((await upload(fc, id, huge).expect(413)).body.error).toBe('image_too_large');
    // 40 megapixels at most, however small the file
    const wide = await sharp({ create: { width: 10_000, height: 4_100, channels: 3, background: '#fff' } }).png().toBuffer();
    expect((await upload(fc, id, wide, 'wide.png').expect(422)).body.error).toBe('image_unreadable');
    expect((await upload(bm, id, await photo(200, 200)).expect(403)).body.error).toBe('lead_not_yours');
    await upload(director2, id, await photo(200, 200)).expect(404);
  });

  it('limits uploads per person and per lead', async () => {
    const id = await lead('[Ảnh] Giới hạn');
    const fake = (n: number, leadId: string, uploader: string) =>
      ownerDb().query(
        `INSERT INTO lead_note_images (tenant_id, lead_id, uploader_id, storage_key, thumb_key, size, width, height, sha256)
         SELECT $1, $2, $3, 'x', 'x', 1, 1, 1, md5(random()::text) FROM generate_series(1, $4)`,
        [tenantId, leadId, uploader, n],
      );
    await fake(30, id, fcUserId);
    const held = await upload(fc, id, await photo(100, 100)).expect(429);
    expect(held.body.error).toBe('upload_rate_limited');
    // The oldest of the 30 leaves the burst in about ten minutes: the browser says how long
    expect(Number(held.headers['retry-after'])).toBeGreaterThan(590);
    expect(Number(held.headers['retry-after'])).toBeLessThanOrEqual(600);
    // Older than ten minutes: the burst is over, the day still counts them
    await ownerDb().query(`UPDATE lead_note_images SET created_at = now() - interval '1 hour' WHERE lead_id = $1`, [id]);
    await upload(fc, id, await photo(100, 100, 50)).expect(201);
    // Another person's 69 more fill the lead to 100
    const { rows } = await ownerDb().query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [demoEmail(1, 'admin')]);
    await fake(69, id, rows[0].id);
    expect((await upload(fc, id, await photo(100, 100, 60)).expect(409)).body.error).toBe('lead_image_limit');
    await ownerDb().query(`DELETE FROM lead_note_images WHERE lead_id = $1`, [id]);
  });

  it('turns a crowd away before reading it, and stops while the disk is nearly full', async () => {
    const id = await lead('[Ảnh] Quá tải');
    // Every place of the process taken (16 in tests): the next upload is refused at once
    const releases = Array.from({ length: 16 }, () => reserveUpload());
    const busy = await upload(fc, id, await photo(100, 100, 70)).expect(503);
    expect(busy.body.error).toBe('upload_busy');
    expect(Number(busy.headers['retry-after'])).toBeGreaterThan(0);
    for (const release of releases) release();
    await upload(fc, id, await photo(100, 100, 70)).expect(201);

    const disk = app.get(DiskSpace);
    const low = { checked: true, path: '/', totalBytes: 100, freeBytes: 5, freePercent: 5, minFreePercent: 15, low: true };
    const spy = vi.spyOn(disk, 'status').mockResolvedValue(low);
    try {
      expect((await upload(fc, id, await photo(100, 100, 80)).expect(507)).body.error).toBe('storage_disk_full');
      // Only the Platform Admin reads the disk
      await director.get(`${API}/platform/settings/disk`).expect(403);
    } finally {
      spy.mockRestore();
    }
    await ownerDb().query(`DELETE FROM lead_note_images WHERE lead_id = $1`, [id]);
  });

  it('an image goes with its note, its erased lead, and when no note carries it within a day', async () => {
    const id = await lead('[Ảnh] Xóa');
    const a = (await upload(fc, id, await photo(300, 300, 70)).expect(201)).body.id as string;
    const { body: note } = await fc.post(`${API}/leads/${id}/notes`).send({ body: 'Sẽ xóa', imageIds: [a] }).expect(201);
    await fc.delete(`${API}/leads/${id}/notes/${note.id}`).expect(204);
    expect(await count('id = $1', [a])).toBe(0);

    const b = (await upload(fc, id, await photo(300, 300, 80)).expect(201)).body.id as string;
    await fc.post(`${API}/leads/${id}/notes`).send({ body: 'Giữ', imageIds: [b] }).expect(201);
    const waiting = (await upload(fc, id, await photo(300, 300, 90)).expect(201)).body.id as string;
    // A day later the waiting upload goes, the one on a note stays
    await app.get(LeadNoteImagesJob).tick(new Date(Date.now() + 25 * 3_600_000));
    expect(await count('id = $1', [waiting])).toBe(0);
    expect(await count('id = $1', [b])).toBe(1);
    // PDP-6: erasing the lead erases its images
    await director.delete(`${API}/leads/${id}`).send({ reason: 'Khách yêu cầu', mode: 'PDP' }).expect(204);
    expect(await count('lead_id = $1', [id])).toBe(0);
  });
});
