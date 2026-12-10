import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
type Agent = ReturnType<typeof request.agent>;
type Option = {
  id: string;
  kind: string;
  code: string;
  label: string;
  active: boolean;
  isDefault: boolean;
  mergedInto: string | null;
};

/**
 * Decided 10/12/2026 (owner): a GA's sources are default ones, which the GA director or Admin keeps,
 * or ones an agent's file added (IMP-25). A file source is made a default one, or moved into
 * another source: its leads take that source, and a later lead naming it is read as that source.
 */
describe('Default and file sources (e2e)', () => {
  let app: INestApplication;
  let head: Agent;
  let fc: Agent;
  let head2: Agent;
  let phone = 912_880_000;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const sources = async (agent: Agent = head) =>
    (
      (await agent.get(`${API}/lead-options`).expect(200)).body
        .items as Option[]
    ).filter((item) => item.kind === 'source');
  const source = async (label: string, agent: Agent = head) =>
    (await sources(agent)).find((item) => item.label === label)!;
  const newLead = async (sourceLabel: string) => {
    const res = await head
      .post(`${API}/leads`)
      .send({
        fullName: 'Khách nguồn',
        phone: `0${++phone}`,
        source: sourceLabel,
        consent: true,
      })
      .expect(201);
    return res.body as { id: string; source: string };
  };
  const sourceOf = async (id: string) =>
    (
      (await ownerDb().query(`SELECT source FROM leads WHERE id = $1`, [id]))
        .rows[0] as { source: string }
    ).source;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [head, fc, head2] = await Promise.all([
      as('head'),
      as('fc'),
      as('head', 2),
    ]);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('decided 10/12/2026: the two sources every GA has are default ones; file sources are not; a source added in the catalogue is', async () => {
    const list = await sources();
    expect(
      list.filter((item) => item.isDefault).map((item) => item.label),
    ).toEqual(['KH hội thảo', 'KH thị trường']);
    expect((await source('Facebook')).isDefault).toBe(false);
    const added = await head
      .post(`${API}/lead-options`)
      .send({ kind: 'source', label: 'Hội chợ' })
      .expect(201);
    expect(added.body).toMatchObject({ isDefault: true, mergedInto: null });
  });

  it('decided 10/12/2026: the GA director makes a file source a default one, audited; agents cannot (PERM-3)', async () => {
    const website = await source('Website');
    await fc.post(`${API}/lead-options/${website.id}/make-default`).expect(403);
    const res = await head
      .post(`${API}/lead-options/${website.id}/make-default`)
      .expect(201);
    expect(res.body).toMatchObject({
      label: 'Website',
      isDefault: true,
      active: true,
    });
    const { rows } = await ownerDb().query(
      `SELECT meta FROM audit_events WHERE entity = 'lead_option' AND entity_id = $1 AND action = 'UPDATE'`,
      [website.id],
    );
    expect(rows.at(-1).meta).toMatchObject({
      before: { isDefault: false },
      after: { isDefault: true },
    });
  });

  it('decided 10/12/2026: moving a file source moves its leads, with history, and a later lead naming it takes the new source', async () => {
    const [first, second] = [await newLead('Zalo'), await newLead('Zalo')];
    const zalo = await source('Zalo');
    const target = await source('KH hội thảo');
    await fc
      .post(`${API}/lead-options/${zalo.id}/merge`)
      .send({ targetId: target.id })
      .expect(403);

    const counts = (
      await head.get(`${API}/lead-options/source-counts`).expect(200)
    ).body.items as { code: string; leads: number }[];
    const before = counts.find((item) => item.code === 'Zalo')?.leads ?? 0;
    expect(before).toBeGreaterThanOrEqual(2);

    const res = await head
      .post(`${API}/lead-options/${zalo.id}/merge`)
      .send({ targetId: target.id })
      .expect(201);
    expect(res.body).toMatchObject({
      leads: before,
      option: { code: 'Zalo', mergedInto: 'KH hội thảo', active: false },
    });
    expect([await sourceOf(first.id), await sourceOf(second.id)]).toEqual([
      'KH hội thảo',
      'KH hội thảo',
    ]);
    const { rows: history } = await ownerDb().query(
      `SELECT old_value, new_value FROM lead_history WHERE lead_id = $1 AND field = 'source'`,
      [first.id],
    );
    expect(history).toEqual([{ old_value: 'Zalo', new_value: 'KH hội thảo' }]);
    const after = (
      await head.get(`${API}/lead-options/source-counts`).expect(200)
    ).body.items as { code: string }[];
    expect(after.some((item) => item.code === 'Zalo')).toBe(false);
    const { rows: audit } = await ownerDb().query(
      `SELECT meta FROM audit_events WHERE entity = 'lead_option' AND entity_id = $1 AND action = 'UPDATE'`,
      [zalo.id],
    );
    expect(audit.at(-1).meta).toMatchObject({
      code: 'Zalo',
      mergedInto: 'KH hội thảo',
      leads: before,
    });

    // The old name, in any case or marks, is read as the source it moved into
    expect(await sourceOf((await newLead('zalo')).id)).toBe('KH hội thảo');
  });

  it('decided 10/12/2026: a default source, a moved one or the source itself cannot be moved', async () => {
    const website = await source('Website');
    const facebook = await source('Facebook');
    const zalo = await source('Zalo');
    const refused = await head
      .post(`${API}/lead-options/${website.id}/merge`)
      .send({ targetId: facebook.id })
      .expect(409);
    expect(refused.body.error).toBe('source_is_default');
    expect(
      (
        await head
          .post(`${API}/lead-options/${zalo.id}/merge`)
          .send({ targetId: facebook.id })
          .expect(409)
      ).body.error,
    ).toBe('source_merged');
    expect(
      (
        await head
          .post(`${API}/lead-options/${facebook.id}/merge`)
          .send({ targetId: zalo.id })
          .expect(409)
      ).body.error,
    ).toBe('source_merged');
    await head
      .post(`${API}/lead-options/${facebook.id}/merge`)
      .send({ targetId: facebook.id })
      .expect(400);
    const interest = (
      await head.get(`${API}/lead-options`).expect(200)
    ).body.items.find((item: Option) => item.kind === 'interest') as Option;
    await head
      .post(`${API}/lead-options/${interest.id}/make-default`)
      .expect(400);
  });

  it('decided 10/12/2026: a source moved into one that moves later follows it', async () => {
    const intro = await source('Giới thiệu');
    const seminar = await source('Hội thảo');
    const market = await source('KH thị trường');
    await head
      .post(`${API}/lead-options/${intro.id}/merge`)
      .send({ targetId: seminar.id })
      .expect(201);
    await head
      .post(`${API}/lead-options/${seminar.id}/merge`)
      .send({ targetId: market.id })
      .expect(201);
    expect((await source('Giới thiệu')).mergedInto).toBe('KH thị trường');
    expect(await sourceOf((await newLead('Giới thiệu')).id)).toBe(
      'KH thị trường',
    );
  });

  it('TEN-7: another GA cannot change or count this GA’s sources', async () => {
    const facebook = await source('Facebook');
    await head2
      .post(`${API}/lead-options/${facebook.id}/make-default`)
      .expect(404);
    const market = await source('KH thị trường', head2);
    await head2
      .post(`${API}/lead-options/${facebook.id}/merge`)
      .send({ targetId: market.id })
      .expect(404);
    await head
      .post(`${API}/lead-options/${facebook.id}/merge`)
      .send({ targetId: market.id })
      .expect(404);
    const other = (
      await head2.get(`${API}/lead-options/source-counts`).expect(200)
    ).body.items as { code: string }[];
    expect(other.some((item) => item.code === 'KH hội thảo')).toBe(false);
  });
});
