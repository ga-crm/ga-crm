import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
type Agent = ReturnType<typeof request.agent>;
type Note = { id: string; body: string; createdAt: string; updatedAt: string };

/**
 * Decided 18/12/2026 (owner): "Sổ tay của tôi". Anyone in a GA keeps quick notes from any screen;
 * only their writer reads them, the GA director included.
 */
describe('Quick notes (e2e)', () => {
  let app: INestApplication;
  let fc: Agent;
  let um: Agent;
  let head: Agent;
  let head2: Agent;

  const signIn = async (email: string, password = PASSWORD) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email, password })
      .expect(200);
    return agent;
  };
  const notes = async (agent: Agent) =>
    ((await agent.get(`${API}/notebook`).expect(200)).body as { items: Note[] })
      .items;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [fc, um, head, head2] = await Promise.all([
      signIn(demoEmail(1, 'fc')),
      signIn(demoEmail(1, 'um')),
      signIn(demoEmail(1, 'head')),
      signIn(demoEmail(2, 'head')),
    ]);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('a person writes, changes and removes their own notes, the one changed last first', async () => {
    const first = (
      await fc
        .post(`${API}/notebook`)
        .send({ body: '  Gọi lại chị Lan sau 17h  ' })
        .expect(201)
    ).body.id as string;
    const second = (
      await fc
        .post(`${API}/notebook`)
        .send({ body: 'Mang bảng minh họa thẻ rời' })
        .expect(201)
    ).body.id as string;
    expect((await notes(fc)).map((note) => note.body)).toEqual([
      'Mang bảng minh họa thẻ rời',
      'Gọi lại chị Lan sau 17h',
    ]);

    await fc
      .patch(`${API}/notebook/${first}`)
      .send({ body: 'Gọi lại chị Lan sau 18h' })
      .expect(204);
    expect((await notes(fc)).map((note) => note.id)).toEqual([first, second]);

    await fc.delete(`${API}/notebook/${second}`).expect(204);
    expect((await notes(fc)).map((note) => note.body)).toEqual([
      'Gọi lại chị Lan sau 18h',
    ]);

    // AUD-3, AUD-4: each change is audited, never with the note's text
    const audit = await ownerDb().query(
      `SELECT action, meta FROM audit_events WHERE entity = 'quick_note' AND entity_id = ANY($1) ORDER BY at`,
      [[first, second]],
    );
    expect(audit.rows.map((row: { action: string }) => row.action)).toEqual([
      'CREATE',
      'CREATE',
      'UPDATE',
      'DELETE',
    ]);
    expect(JSON.stringify(audit.rows)).not.toContain('chị Lan');
  });

  it('nobody else reads or changes them: the GA director, the line manager, another GA (TEN-7)', async () => {
    const id = (
      await fc
        .post(`${API}/notebook`)
        .send({ body: 'Riêng của tôi' })
        .expect(201)
    ).body.id as string;
    for (const other of [um, head, head2]) {
      expect(JSON.stringify(await notes(other))).not.toContain('Riêng của tôi');
      await other
        .patch(`${API}/notebook/${id}`)
        .send({ body: 'Sửa trộm' })
        .expect(404);
      await other.delete(`${API}/notebook/${id}`).expect(404);
    }
    expect((await notes(fc)).find((note) => note.id === id)?.body).toBe(
      'Riêng của tôi',
    );
  });

  it('a note is 1 to 2000 characters; a notebook holds at most 500 notes', async () => {
    await fc.post(`${API}/notebook`).send({ body: '   ' }).expect(400);
    await fc
      .post(`${API}/notebook`)
      .send({ body: 'x'.repeat(2001) })
      .expect(400);
    await fc.post(`${API}/notebook`).send({ body: 'ok', extra: 1 }).expect(400);

    const userId = (
      await ownerDb().query(`SELECT id FROM users WHERE email = $1`, [
        demoEmail(1, 'um'),
      ])
    ).rows[0].id as string;
    await ownerDb().query(
      `INSERT INTO quick_notes (tenant_id, user_id, body)
         SELECT tenant_id, id, 'Ghi chú ' || n FROM users, generate_series(1, 500) n WHERE id = $1`,
      [userId],
    );
    const full = await um
      .post(`${API}/notebook`)
      .send({ body: 'Một ghi chú nữa' })
      .expect(409);
    expect(full.body.error).toBe('quick_note_limit');
    expect(await notes(um)).toHaveLength(200);
  });

  it('platform staff keep no notebook', async () => {
    const platform = await signIn(
      process.env.PLATFORM_ADMIN_EMAIL!,
      process.env.PLATFORM_ADMIN_PASSWORD!,
    );
    await platform.get(`${API}/notebook`).expect(403);
  });
});
