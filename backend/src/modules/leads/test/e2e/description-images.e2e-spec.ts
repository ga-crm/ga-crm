import type { INestApplication } from '@nestjs/common';
import sharp from 'sharp';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { demoEmail, seedDemoData } from '../../../../../test/support/demo-data.js';
import { ObjectStorage } from '../../../../core/storage/object-storage.js';
import { LeadNoteImagesJob } from '../../note-images/lead-note-images.job.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;
type Detail = {
  lead: { description: string | null };
  descriptionImages: { id: string; width: number; height: number }[];
  history: { field: string; oldValue: string | null; newValue: string | null }[];
};

/** PNG keeps every shade apart, so two photos are never taken for the same one picked twice. */
const photo = (hue: number) =>
  sharp({ create: { width: 400, height: 300, channels: 3, background: { r: hue, g: 80, b: 40 } } })
    .png()
    .toBuffer();

/**
 * Decided 26/12/2026 (owner): the customer's description on the lead page holds images beside its
 * text. Who may change the description adds and removes them, who sees the lead sees them.
 */
describe('Lead description images (e2e)', () => {
  let app: INestApplication;
  let fc: Agent;
  let director: Agent;
  let bm: Agent;
  let admin: Agent;
  let director2: Agent;
  let phones = 0;
  let hue = 0;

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
        .send({ fullName: name, phone: `09160000${String(phones).padStart(2, '0')}`, source: 'Facebook', assignedAgentCode: FC })
        .expect(201)
    ).body.id as string;
  };
  const upload = async (agent: Agent, leadId: string, status = 201, query = '?for=description') => {
    hue += 1;
    const response = await agent.post(`${API}/leads/${leadId}/images${query}`).attach('file', await photo(hue), 'anh.png').expect(status);
    return response.body.id as string;
  };
  const patch = (agent: Agent, leadId: string, body: object) => agent.patch(`${API}/leads/${leadId}`).send(body);
  const detail = async (agent: Agent, leadId: string) => (await agent.get(`${API}/leads/${leadId}`).expect(200)).body as Detail;
  const ids = async (agent: Agent, leadId: string) => (await detail(agent, leadId)).descriptionImages.map((image) => image.id);
  const count = async (where: string, params: unknown[]) =>
    Number((await ownerDb().query<{ n: string }>(`SELECT count(*) AS n FROM lead_note_images WHERE ${where}`, params)).rows[0].n);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [fc, director, bm, admin, director2] = await Promise.all([as('fc'), as('head'), as('bm'), as('admin'), as('head', 2)]);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('saves text and images together, seen by who sees the lead; another GA gets 404 (TEN-7)', async () => {
    const id = await lead('[Mô tả] Chị Hoa');
    const a = await upload(fc, id);
    // Waiting until the description is saved: its uploader only
    await director.get(`${API}/leads/${id}/images/${a}`).expect(404);
    await patch(fc, id, { description: 'Kế toán, hai con nhỏ', addImageIds: [a] }).expect(200);
    const seen = await detail(fc, id);
    expect(seen.lead.description).toBe('Kế toán, hai con nhỏ');
    expect(seen.descriptionImages).toEqual([{ id: a, width: 400, height: 300 }]);
    for (const reader of [fc, director, bm, admin]) await reader.get(`${API}/leads/${id}/images/${a}?size=small`).expect(200);
    await director2.get(`${API}/leads/${id}/images/${a}`).expect(404);
    await director2.post(`${API}/leads/${id}/images?for=description`).attach('file', await photo(200), 'anh.png').expect(404);
    await patch(director2, id, { removeImageIds: [a] }).expect(404);
    expect(await ids(fc, id)).toEqual([a]);
    // LEAD-20, AUD-3: the change is in the history (counts only) and the audit log
    expect(seen.history.find((row) => row.field === 'descriptionImages')).toMatchObject({ oldValue: '0', newValue: '1' });
    const { rows } = await ownerDb().query<{ meta: { fields: string[] } }>(
      `SELECT meta FROM audit_events WHERE entity = 'lead' AND entity_id = $1 AND action = 'UPDATE' ORDER BY at DESC LIMIT 1`,
      [id],
    );
    expect(rows[0].meta.fields).toEqual(['description', 'descriptionImages']);
  });

  it('LEAD-3: a new lead takes its description at once, then its images from whoever added it (30/12/2026)', async () => {
    const add = async (agent: Agent, phone: string, body: object) =>
      (await agent.post(`${API}/leads`).send({ fullName: '[Mô tả] Lead mới', phone, source: 'Facebook', ...body }).expect(201)).body.id as string;
    const own = await add(fc, '0917000001', { description: '  Kế toán, hai con nhỏ  ' });
    const mine = await upload(fc, own);
    await patch(fc, own, { addImageIds: [mine] }).expect(200);
    expect((await detail(fc, own)).lead.description).toBe('Kế toán, hai con nhỏ');
    expect(await ids(fc, own)).toEqual([mine]);
    // Admin adds one nobody holds yet; a blank description is none
    const pooled = await add(admin, '0917000002', { description: '   ' });
    const theirs = await upload(admin, pooled);
    await patch(admin, pooled, { addImageIds: [theirs] }).expect(200);
    expect((await detail(admin, pooled)).lead.description).toBeNull();
    expect(await ids(admin, pooled)).toEqual([theirs]);
    await fc
      .post(`${API}/leads`)
      .send({ fullName: 'Dài', phone: '0917000003', source: 'Facebook', description: 'a'.repeat(2001) })
      .expect(400);
  });

  it('LEAD-3: whoever adds a lead puts images on its first note, also for another agent (30/12/2026)', async () => {
    const { id, noteId } = (
      await admin
        .post(`${API}/leads`)
        .send({ fullName: '[Ghi chú] Lead mới', phone: '0917000011', source: 'Facebook', assignedAgentCode: FC, note: 'Khách gửi ảnh' })
        .expect(201)
    ).body as { id: string; noteId: string };
    const attach = (agent: Agent, imageIds: string[]) => agent.post(`${API}/leads/${id}/notes/${noteId}/images`).send({ imageIds });
    const first = await upload(admin, id, 201, '');
    await attach(admin, [first]).expect(204);
    // Its holder reads the note with its image
    await fc.get(`${API}/leads/${id}/images/${first}`).expect(200);
    // Only the author adds to it, at most 5 in all, and only images of their own
    const theirs = await upload(fc, id, 201, '');
    expect((await attach(fc, [theirs]).expect(403)).body.error).toBe('note_not_editable');
    await attach(admin, [theirs]).expect(400);
    await attach(admin, []).expect(400);
    const more = [];
    for (let n = 0; n < 5; n += 1) more.push(await upload(admin, id, 201, ''));
    await attach(admin, more).expect(400);
    await attach(admin, more.slice(0, 4)).expect(204);
    // Someone who did not write the note cannot send images for it, and without a first note nobody but the holder can
    await upload(bm, id, 403, '');
    await upload(admin, await lead('[Ghi chú] Không ghi chú'), 403, '');
    // TEN-7
    await attach(director2, [first]).expect(404);
  });

  it('LEAD-7: whoever works the lead adds and removes them, a line manager and Admin included', async () => {
    const id = await lead('[Mô tả] Anh Bình');
    const mine = await upload(fc, id);
    await patch(fc, id, { addImageIds: [mine] }).expect(200);
    const theirs = await upload(bm, id);
    await patch(bm, id, { addImageIds: [theirs] }).expect(200);
    const admins = await upload(admin, id);
    // Swapped in one save: images stand alone, without text
    await patch(admin, id, { addImageIds: [admins], removeImageIds: [mine] }).expect(200);
    expect((await detail(fc, id)).lead.description).toBeNull();
    expect(await ids(fc, id)).toEqual([theirs, admins]);
    await fc.get(`${API}/leads/${id}/images/${mine}`).expect(404);
    // Removing one a colleague already removed is no error
    await patch(fc, id, { removeImageIds: [mine] }).expect(200);
    // A note's image is still for who writes the notes
    await upload(bm, id, 403, '');
    await upload(fc, id, 400, '?for=elsewhere');
  });

  it('removes the stored files of an image taken off', async () => {
    const id = await lead('[Mô tả] Cô Lan');
    const a = await upload(fc, id);
    await patch(fc, id, { addImageIds: [a] }).expect(200);
    const remove = vi.spyOn(app.get(ObjectStorage), 'remove');
    try {
      await patch(fc, id, { removeImageIds: [a] }).expect(200);
      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove.mock.calls[0][0]).toHaveLength(2);
    } finally {
      remove.mockRestore();
    }
    expect(await count('id = $1', [a])).toBe(0);
  });

  it("refuses the whole change for an image that is not this person's waiting upload, and past 10", async () => {
    const id = await lead('[Mô tả] Chú Tâm');
    const other = await lead('[Mô tả] Lead khác');
    const refused = async (agent: Agent, addImageIds: string[]) => {
      const answer = await patch(agent, id, { description: 'Không được lưu', addImageIds }).expect(400);
      expect(answer.body.error).toBe('invalid_input');
    };
    const elsewhere = await upload(fc, other);
    await refused(fc, [elsewhere]);
    const mine = await upload(fc, id);
    await refused(director, [mine]);
    // On a note already: never in both places
    await fc.post(`${API}/leads/${id}/notes`).send({ body: 'Gặp khách', imageIds: [mine] }).expect(201);
    await refused(fc, [mine]);
    // And a removal never reaches a note's image
    await patch(fc, id, { removeImageIds: [mine] }).expect(200);
    expect(await count('id = $1', [mine])).toBe(1);

    const ten: string[] = [];
    for (let n = 0; n < 10; n += 1) ten.push(await upload(fc, id));
    await patch(fc, id, { addImageIds: ten }).expect(200);
    const extra = await upload(fc, id);
    await refused(fc, [extra]);
    // One out, one in still fits
    await patch(fc, id, { addImageIds: [extra], removeImageIds: [ten[0]] }).expect(200);
    expect(await ids(fc, id)).toHaveLength(10);
    expect((await detail(fc, id)).lead.description).toBeNull();
    // One on the description cannot go on a note
    await fc.post(`${API}/leads/${id}/notes`).send({ body: 'Lấy lại ảnh', imageIds: [extra] }).expect(400);
  });

  it('keeps them past the daily clean-up, moves them on a merge (LEAD-41), erases them with the lead (PDP-6)', async () => {
    const keep = await lead('[Mô tả] Giữ');
    const gone = await lead('[Mô tả] Gộp');
    const a = await upload(fc, keep);
    const b = await upload(fc, gone);
    await patch(fc, keep, { addImageIds: [a] }).expect(200);
    await patch(fc, gone, { addImageIds: [b] }).expect(200);
    const waiting = await upload(fc, keep);
    await app.get(LeadNoteImagesJob).tick(new Date(Date.now() + 25 * 3_600_000));
    expect(await count('id = $1', [waiting])).toBe(0);
    expect(await ids(fc, keep)).toEqual([a]);
    await admin.post(`${API}/leads/merge`).send({ keepId: keep, mergeId: gone }).expect(204);
    expect(await ids(fc, keep)).toEqual([a, b]);
    await director.delete(`${API}/leads/${keep}`).send({ reason: 'Khách yêu cầu', mode: 'PDP' }).expect(204);
    expect(await count('lead_id = $1', [keep])).toBe(0);
  });
});
