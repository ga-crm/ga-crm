import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import { withClientCode } from '../../../../../test/support/clients.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const LEAD_PHONE = '0912345671';
const CLIENT_PHONE = '0912345672';

type Ref = { kind: 'LEAD' | 'CLIENT'; id: string };
type Card = Ref & {
  name: string;
  phone: string | null;
  phoneShown: boolean;
  agents: string[];
};
type Agent = ReturnType<typeof request.agent>;

/** Decided 22/12/2026 (owner): `@Tên khách` in a message, with a card each reader sees as they may. */
describe('Chat: tagged customers (e2e)', () => {
  let app: INestApplication;
  const people: Record<string, Agent> = {};
  const ids: Record<string, string> = {};
  let lead: Ref;
  let client: Ref;
  let ofUm: Ref;
  let talk: string;

  const signIn = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const search = async (who: string, q: string) =>
    (await people[who].get(`${API}/chat/customers`).query({ q }).expect(200))
      .body.items as Card[];
  const cards = async (who: string, refs: Ref[]) => {
    const of = (kind: Ref['kind']) =>
      refs
        .filter((ref) => ref.kind === kind)
        .map((ref) => ref.id)
        .join(',');
    return (
      await people[who]
        .get(`${API}/chat/customers/cards`)
        .query({ leads: of('LEAD'), clients: of('CLIENT') })
        .expect(200)
    ).body.items as Card[];
  };
  const post = (who: string, body: string, customers: Ref[], id = talk) =>
    people[who]
      .post(`${API}/chat/conversations/${id}/messages`)
      .send({ clientMsgId: randomUUID(), body, customers });
  const messages = async (who: string) =>
    (
      await people[who]
        .get(`${API}/chat/conversations/${talk}/messages`)
        .expect(200)
    ).body.items as {
      seq: number;
      body: string | null;
      data: { customers?: (Ref & { name: string })[] };
    }[];
  const newLead = async (who: string, fullName: string, phone: string) =>
    ({
      kind: 'LEAD',
      id: (
        await people[who]
          .post(`${API}/leads`)
          .send({ fullName, phone, source: 'Facebook', consent: false })
          .expect(201)
      ).body.id as string,
    }) as Ref;

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    for (const key of ['head', 'admin', 'um', 'fc'])
      people[key] = await signIn(key);
    people.head2 = await signIn('head', 2);
    const { rows } = await ownerDb().query<{ id: string; email: string }>(
      `SELECT id, email FROM users`,
    );
    for (const key of ['um', 'fc'])
      ids[key] = rows.find((row) => row.email === demoEmail(1, key))!.id;
    lead = await newLead('fc', 'Đặng Thị Ngọc', LEAD_PHONE);
    ofUm = await newLead('um', 'Đặng Khách Trưởng Nhóm', '0912345673');
    client = {
      kind: 'CLIENT',
      id: (
        await people.fc
          .post(`${API}/clients`)
          .send(
            withClientCode({
              policyNo: '600000001',
              role: 'PO',
              name: 'Đặng Văn Hòa',
              phone: CLIENT_PHONE,
            }),
          )
          .expect(201)
      ).body.id as string,
    };
    talk = (
      await people.fc
        .post(`${API}/chat/direct`)
        .send({ userId: ids.um })
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('LEAD-6, CUS-5: finds leads and clients by name without diacritics, only those the person sees', async () => {
    const found = await search('fc', 'dang');
    expect(found.map((item) => item.id).sort()).toEqual(
      [lead.id, client.id].sort(),
    );
    expect(found.find((item) => item.id === lead.id)).toMatchObject({
      kind: 'LEAD',
      phone: LEAD_PHONE,
      phoneShown: true,
      stage: 'NEW',
    });
    expect(found.find((item) => item.id === client.id)).toMatchObject({
      kind: 'CLIENT',
      phone: CLIENT_PHONE,
      activePolicies: 0,
    });
    expect((await search('um', 'dang')).map((item) => item.id)).toContain(
      ofUm.id,
    );
  });

  it('PDP-3: a number finds a customer only for who may see that number', async () => {
    expect((await search('fc', '0912 345 671')).map((i) => i.id)).toEqual([
      lead.id,
    ]);
    expect((await search('fc', CLIENT_PHONE)).map((i) => i.id)).toEqual([
      client.id,
    ]);
    expect((await search('head', LEAD_PHONE)).map((i) => i.id)).toEqual([
      lead.id,
    ]);
    // Admin opens the lead but sees its phone masked
    expect(await search('admin', LEAD_PHONE)).toEqual([]);
    expect(await search('fc', '0912345673')).toEqual([]);
  });

  it('the message keeps kind, id and name, never the phone; deleting the name drops the tag', async () => {
    const sent = (
      await post('fc', 'Chị xem giúp @Đặng Thị Ngọc nhé', [
        lead,
        lead,
        client,
      ]).expect(201)
    ).body;
    expect(sent.data).toEqual({
      customers: [{ ...lead, name: 'Đặng Thị Ngọc' }],
    });
    expect(JSON.stringify(await messages('um'))).not.toContain(LEAD_PHONE);
  });

  it('PDP-3: each reader gets the card they may see; one without access gets none', async () => {
    const both = [lead, client];
    for (const who of ['fc', 'um', 'head'])
      expect((await cards(who, both)).map((card) => card.phone).sort()).toEqual(
        [LEAD_PHONE, CLIENT_PHONE],
      );
    const admin = await cards('admin', both);
    const adminLead = admin.find((card) => card.kind === 'LEAD')!;
    expect(adminLead.phoneShown).toBe(false);
    expect(adminLead.phone).not.toBe(LEAD_PHONE);
    expect(admin.find((card) => card.kind === 'CLIENT')!.phone).toBe(
      CLIENT_PHONE,
    );
    // The team leader tags their own lead to the agent, who does not see it
    await post('um', 'Em gọi @Đặng Khách Trưởng Nhóm chưa', [ofUm]).expect(201);
    expect(await cards('fc', [ofUm])).toEqual([]);
  });

  it('TEN-3, TEN-7: nobody tags or reads a customer they do not see, nor one of another GA', async () => {
    await post('fc', 'Hỏi @Đặng Khách Trưởng Nhóm', [ofUm]).expect(404);
    expect(await search('head2', 'dang')).toEqual([]);
    expect(await cards('head2', [lead, client])).toEqual([]);
    const foreign = await newLead('head2', 'Khách GA Hai', '0912345674');
    await post('fc', 'Hỏi @Khách GA Hai', [foreign]).expect(404);
    expect(await cards('head', [foreign])).toEqual([]);
  });

  it('an edit keeps, adds and drops tags with the text; a recall wipes them', async () => {
    const { seq } = (
      await post('fc', 'Nhờ chị gọi @Đặng Thị Ngọc', [lead]).expect(201)
    ).body as { seq: number };
    const path = `${API}/chat/conversations/${talk}/messages/${seq}`;
    const stored = async () =>
      (await messages('fc')).find((message) => message.seq === seq)!;
    const names = async () =>
      ((await stored()).data.customers ?? []).map((customer) => customer.name);

    await people.fc
      .patch(path)
      .send({ body: 'Nhờ chị gọi gấp @Đặng Thị Ngọc' })
      .expect(204);
    expect(await names()).toEqual(['Đặng Thị Ngọc']);
    await people.fc
      .patch(path)
      .send({
        body: '@Đặng Thị Ngọc và @Đặng Văn Hòa',
        customers: [lead, client],
      })
      .expect(204);
    expect(await names()).toEqual(['Đặng Thị Ngọc', 'Đặng Văn Hòa']);
    await people.fc.patch(path).send({ body: 'Thôi ạ' }).expect(204);
    expect((await stored()).data).toEqual({});
    await people.fc
      .patch(path)
      .send({ body: '@Đặng Văn Hòa', customers: [client] })
      .expect(204);
    await people.fc.delete(path).expect(204);
    expect(await stored()).toMatchObject({ body: null, data: {} });
  });

  it('refuses wrong input: a short search, an unknown kind, a bad id, more than 5 customers', async () => {
    await people.fc.get(`${API}/chat/customers?q=a`).expect(400);
    await people.fc.get(`${API}/chat/customers/cards?leads=abc`).expect(400);
    await post('fc', 'x', [
      { kind: 'POLICY', id: lead.id } as unknown as Ref,
    ]).expect(400);
    await post(
      'fc',
      'x',
      Array.from({ length: 6 }, () => lead),
    ).expect(400);
  });
});
