import type { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { ObjectStorage } from '../../../../core/storage/object-storage.js';
import { ChatNoticesJob } from '../../notices/chat-notices.job.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const APP_ORIGIN = new URL(process.env.APP_URL!).origin;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const PDF = Buffer.from('%PDF-1.7\n% hợp đồng mẫu\n');

type Message = { seq: number; body: string | null; data: { files?: { id: string; name: string; kind: string }[] } };

/** Realtime slice C4: files (K8). */
describe('Chat: files (e2e)', () => {
  let app: INestApplication;
  const ids: Record<string, string> = {};
  const cookies: Record<string, string> = {};
  let tenantId: string;

  const signIn = async (key: string, ga = 1) => {
    const res = await request(app.getHttpServer())
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .map((line) => line.split(';')[0])
      .find((pair) => pair.startsWith('crm_session='))!;
  };
  const as = (who: string) => {
    const server = request(app.getHttpServer());
    const wrap = (test: request.Test) => test.set('Cookie', cookies[who]).set('Origin', APP_ORIGIN);
    return {
      get: (path: string) => wrap(server.get(`${API}${path}`)),
      post: (path: string) => wrap(server.post(`${API}${path}`)),
      put: (path: string) => wrap(server.put(`${API}${path}`)),
      delete: (path: string) => wrap(server.delete(`${API}${path}`)),
    };
  };
  const direct = async (who: string, withWhom: string) =>
    (await as(who).post('/chat/direct').send({ userId: ids[withWhom] }).expect(201)).body.id as string;
  const send = async (who: string, id: string, body: string, extra: object = {}) =>
    (
      await as(who)
        .post(`/chat/conversations/${id}/messages`)
        .send({ clientMsgId: randomUUID(), body, ...extra })
        .expect(201)
    ).body as Message;
  const upload = (who: string, id: string, files: [Buffer, string][]) => {
    let test = as(who).post(`/chat/conversations/${id}/files`);
    for (const [content, name] of files) test = test.attach('files', content, name);
    return test;
  };

  beforeAll(async () => {
    const redis = new Redis(process.env.REDIS_URL!);
    await redis.flushdb();
    await redis.quit();
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    const { rows } = await ownerDb().query<{ id: string; email: string; tenant_id: string }>(
      `SELECT id, email, tenant_id FROM users WHERE email LIKE '%.gacrm.local'`,
    );
    for (const key of ['head', 'admin', 'bm', 'um', 'fc'])
      ids[key] = rows.find((row) => row.email === demoEmail(1, key))!.id;
    tenantId = rows.find((row) => row.email === demoEmail(1, 'fc'))!.tenant_id;
    for (const key of ['head', 'admin', 'bm', 'um', 'fc']) cookies[key] = await signIn(key);
    cookies.head2 = await signIn('head', 2);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('files (K8)', () => {
    it('sends an image and a PDF; members open them, others get 404 (TEN-7), the GA head may (K3)', async () => {
      const id = await direct('fc', 'um');
      const uploaded = (await upload('fc', id, [[PNG, 'anh-chup.png'], [PDF, 'Hợp đồng.pdf']]).expect(201)).body.items as {
        id: string;
        kind: string;
        contentType: string;
      }[];
      expect(uploaded.map((file) => [file.kind, file.contentType])).toEqual([
        ['IMAGE', 'image/png'],
        ['FILE', 'application/pdf'],
      ]);
      // Before it is sent, only the uploader can open it
      await as('um').get(`/chat/files/${uploaded[0].id}`).expect(404);

      const message = await send('fc', id, '', { fileIds: uploaded.map((file) => file.id) });
      expect(message.data.files?.map((file) => file.name)).toEqual(['anh-chup.png', 'Hợp đồng.pdf']);

      const image = await as('um').get(`/chat/files/${uploaded[0].id}`).buffer(true).expect(200);
      expect(image.headers['content-type']).toBe('image/png');
      expect(image.headers['content-disposition']).toMatch(/^inline/);
      expect(image.headers['content-security-policy']).toContain('sandbox');
      expect(Buffer.compare(image.body as Buffer, PNG)).toBe(0);
      const pdf = await as('um').get(`/chat/files/${uploaded[1].id}`).buffer(true).expect(200);
      expect(pdf.headers['content-disposition']).toContain("attachment; filename=\"Hop dong.pdf\"; filename*=UTF-8''");

      await as('bm').get(`/chat/files/${uploaded[0].id}`).expect(404);
      await as('head2').get(`/chat/files/${uploaded[0].id}`).expect(404);
      await as('head').get(`/chat/files/${uploaded[0].id}`).expect(200);
    });

    it('refuses other types whatever their name, oversized files, too many files and non-members', async () => {
      const id = await direct('fc', 'head');
      const svg = await upload('fc', id, [[Buffer.from('<svg onload="alert(1)"/>'), 'logo.png']]).expect(415);
      expect(svg.body.error).toBe('chat_file_type');
      const big = await upload('fc', id, [[Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]), 'lon.pdf']]).expect(413);
      expect(big.body.error).toBe('chat_file_too_large');
      const many = await upload('fc', id, Array.from({ length: 6 }, (_, index): [Buffer, string] => [PDF, `${index}.pdf`])).expect(400);
      expect(many.body.error).toBe('chat_too_many_files');
      await upload('bm', id, [[PDF, 'a.pdf']]).expect(404);
      await upload('head2', id, [[PDF, 'a.pdf']]).expect(404);
    });

    it('a file goes only with a message of its uploader, in its conversation, once', async () => {
      const id = await direct('fc', 'admin');
      const [file] = (await upload('fc', id, [[PDF, 'a.pdf']]).expect(201)).body.items as { id: string }[];
      await as('admin')
        .post(`/chat/conversations/${id}/messages`)
        .send({ clientMsgId: randomUUID(), body: 'của người khác', fileIds: [file.id] })
        .expect(404);
      await send('fc', id, 'lần đầu', { fileIds: [file.id] });
      await as('fc')
        .post(`/chat/conversations/${id}/messages`)
        .send({ clientMsgId: randomUUID(), body: 'lần hai', fileIds: [file.id] })
        .expect(404);
      // A message needs text or a file
      await as('fc').post(`/chat/conversations/${id}/messages`).send({ clientMsgId: randomUUID(), body: '' }).expect(400);
    });

    it('PDP: recalling a message deletes its files from storage', async () => {
      const id = await direct('fc', 'bm');
      const [file] = (await upload('fc', id, [[PDF, 'cccd.pdf']]).expect(201)).body.items as { id: string }[];
      const message = await send('fc', id, 'giấy tờ', { fileIds: [file.id] });
      const { rows } = await ownerDb().query<{ storage_key: string }>(`SELECT storage_key FROM chat_files WHERE id = $1`, [file.id]);

      await as('fc').delete(`/chat/conversations/${id}/messages/${message.seq}`).expect(204);

      await as('bm').get(`/chat/files/${file.id}`).expect(404);
      await expect(app.get(ObjectStorage).get(rows[0].storage_key)).rejects.toThrow();
      const [stored] = (await as('bm').get(`/chat/conversations/${id}/messages`).expect(200)).body.items as Message[];
      expect(stored.data.files).toBeUndefined();
    });

    it('uploads never sent are removed after a day', async () => {
      const id = await direct('um', 'head');
      const [file] = (await upload('um', id, [[PDF, 'nhap.pdf']]).expect(201)).body.items as { id: string }[];
      await ownerDb().query(`UPDATE chat_files SET created_at = now() - interval '25 hours' WHERE id = $1`, [file.id]);
      await app.get(ChatNoticesJob).tick(new Date());
      const { rows } = await ownerDb().query(`SELECT 1 FROM chat_files WHERE id = $1`, [file.id]);
      expect(rows).toHaveLength(0);
    });

    it('section 5.2: uploads stop at the plan\'s storage limit', async () => {
      const id = await direct('um', 'admin');
      await ownerDb().query(`UPDATE tenants SET storage_mb = 1 WHERE id = $1`, [tenantId]);
      try {
        const res = await upload('um', id, [[Buffer.concat([PDF, Buffer.alloc(1024 * 1024)]), 'lon.pdf']]).expect(409);
        expect(res.body.error).toBe('plan_storage_limit');
      } finally {
        await ownerDb().query(`UPDATE tenants SET storage_mb = NULL WHERE id = $1`, [tenantId]);
      }
    });
  });
});
