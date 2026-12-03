import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { connection } from '../../../../../test/support/collections.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;

/** NOTE-8 editing notes (slice 3c); split from the board suite (list-board) on 02/12/2026. */
describe('Lead note editing (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let head2: Agent;
  let leadId: string;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const history = async (id: string) =>
    (await fc.get(`${API}/leads/${id}`).expect(200)).body.history as {
      field: string;
      oldValue: string | null;
      newValue: string | null;
      note: string | null;
    }[];

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('head', 2),
    ]);
    for (const [index, name] of ['Lead Bảng 1', 'Lead Bảng 2'].entries()) {
      const id = (
        await head
          .post(`${API}/leads`)
          .send({
            fullName: name,
            phone: `093700000${index}`,
            source: 'Facebook',
            consent: true,
            assignedAgentCode: FC,
          })
          .expect(201)
      ).body.id as string;
      leadId ??= id;
    }
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('NOTE-8: the author edits a note within 24 hours; the old text stays in the history', async () => {
    const id = (
      await fc
        .post(`${API}/leads/${leadId}/notes`)
        .send({ body: 'Khách thích gói 500 triệu' })
        .expect(201)
    ).body.id as string;
    await fc
      .patch(`${API}/leads/${leadId}/notes/${id}`)
      .send({ body: 'Khách thích gói 300 triệu' })
      .expect(204);
    const { body } = await fc.get(`${API}/leads/${leadId}`).expect(200);
    const note = body.interactions.find(
      (item: { id: string }) => item.id === id,
    );
    expect(note.note).toBe('Khách thích gói 300 triệu');
    expect(note.editedAt).toEqual(expect.any(String));
    expect(
      (await history(leadId)).find((item) => item.field === 'noteEdited'),
    ).toMatchObject({
      oldValue: 'Khách thích gói 500 triệu',
      newValue: 'Khách thích gói 300 triệu',
    });

    // Someone else, even a lead manager, cannot change it
    const other = await head
      .patch(`${API}/leads/${leadId}/notes/${id}`)
      .send({ body: 'x' })
      .expect(403);
    expect(other.body.error).toBe('note_not_editable');
    await head2
      .patch(`${API}/leads/${leadId}/notes/${id}`)
      .send({ body: 'x' })
      .expect(404);

    await connection
      .collection('interactions')
      .updateOne(
        { _id: id },
        { $set: { createdAt: new Date(Date.now() - 25 * 3_600_000) } },
      );
    const late = await fc
      .patch(`${API}/leads/${leadId}/notes/${id}`)
      .send({ body: 'Quá hạn sửa' })
      .expect(403);
    expect(late.body.error).toBe('note_not_editable');
  });

  it('NOTE-8: a plain note can be deleted, a recorded contact cannot', async () => {
    const note = (
      await fc
        .post(`${API}/leads/${leadId}/notes`)
        .send({ body: 'Ghi nhầm lead' })
        .expect(201)
    ).body.id as string;
    const call = (
      await fc
        .post(`${API}/leads/${leadId}/activities`)
        .send({ type: 'CALL', note: 'Gọi được khách' })
        .expect(201)
    ).body.id as string;
    await fc.delete(`${API}/leads/${leadId}/notes/${call}`).expect(403);
    await fc
      .patch(`${API}/leads/${leadId}/notes/${call}`)
      .send({ body: 'Gọi được khách, hẹn gặp', outcome: 'Hẹn gặp' })
      .expect(204);
    await fc.delete(`${API}/leads/${leadId}/notes/${note}`).expect(204);
    const { body } = await fc.get(`${API}/leads/${leadId}`).expect(200);
    const ids = body.interactions.map((item: { id: string }) => item.id);
    expect(ids).not.toContain(note);
    expect(
      body.interactions.find((item: { id: string }) => item.id === call),
    ).toMatchObject({ note: 'Gọi được khách, hẹn gặp', outcome: 'Hẹn gặp' });
    expect(
      (await history(leadId)).find((item) => item.field === 'noteDeleted')
        ?.oldValue,
    ).toBe('Ghi nhầm lead');
  });
});
