import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';

const API = '/api/v1';
const PASSWORD = 'demo-password-123';
const UM = '00100003';
const FC = '00100004';
type Agent = ReturnType<typeof request.agent>;
type RequestView = {
  id: string;
  status: string;
  decidedBy: string | null;
  records: { id: string; name: string | null; deleted: boolean }[];
};

/**
 * Decided 16/12/2026 (owner): a lead deleted, erased or merged while a request to assign it waits
 * leaves the request; a request left with no lead is cancelled by whoever removed it. The request
 * page marks such leads as deleted instead of linking to a page that no longer opens.
 */
describe('Pending requests let removed leads go (e2e)', () => {
  let app: INestApplication;
  let director: Agent;
  let um: Agent;
  let director2: Agent;
  let grants: Record<string, string[]>;
  let phones = 0;

  const as = async (key: string, ga = 1) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/sign-in/email`)
      .send({ email: demoEmail(ga, key), password: PASSWORD })
      .expect(200);
    return agent;
  };
  const lead = async () => {
    phones += 1;
    return (
      await director
        .post(`${API}/leads`)
        .send({
          fullName: `Khách Bị Xóa ${phones}`,
          phone: `09150000${String(phones).padStart(2, '0')}`,
          source: 'Facebook',
          assignedAgentCode: UM,
        })
        .expect(201)
    ).body.id as string;
  };
  /** The line manager asks to give these leads to the FC: one request naming all of them. */
  const ask = async (leadIds: string[]) => {
    await um
      .post(`${API}/leads/assign`)
      .send({ leadIds, agentCode: FC })
      .expect(201);
    const items = (await director.get(`${API}/assignment-requests`).expect(200))
      .body.items as RequestView[];
    return items.find((item) =>
      item.records.some((record) => record.id === leadIds[0]),
    )!.id;
  };
  const view = async (id: string, by = director) =>
    (
      (await by.get(`${API}/assignment-requests`).expect(200)).body
        .items as RequestView[]
    ).find((item) => item.id === id);
  const remove = (id: string, mode: 'SOFT' | 'PDP') =>
    director
      .delete(`${API}/leads/${id}`)
      .send({ reason: 'Tạo nhầm', mode })
      .expect(204);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    [director, um, director2] = await Promise.all([
      as('head'),
      as('um'),
      as('head', 2),
    ]);
    grants = (await director.get(`${API}/permissions`).expect(200)).body
      .grants as Record<string, string[]>;
    await director
      .put(`${API}/permissions`)
      .send({ grants: { ...grants, UM: [...grants.UM, 'leads.assign_line'] } })
      .expect(204);
  });

  afterAll(async () => {
    if (grants) await director.put(`${API}/permissions`).send({ grants });
    await stopApp(app);
  });

  it('decided 16/12/2026: deleting one of two leads keeps the request for the other; deleting both cancels it', async () => {
    const [first, second] = [await lead(), await lead()];
    const id = await ask([first, second]);

    await remove(first, 'SOFT');
    const kept = await view(id);
    expect(kept).toMatchObject({ status: 'PENDING' });
    expect(kept!.records.map((record) => record.id)).toEqual([second]);
    expect(kept!.records[0].deleted).toBe(false);

    await remove(second, 'SOFT');
    const cancelled = await view(id);
    expect(cancelled).toMatchObject({ status: 'CANCELLED' });
    expect(cancelled!.decidedBy).not.toBeNull();
    // The cancelled request still names the lead, marked deleted, as the sender sees it too
    expect(cancelled!.records).toEqual([
      expect.objectContaining({ id: second, deleted: true }),
    ]);
    expect((await view(id, um))!.records[0].deleted).toBe(true);
    // Nothing is left to approve
    await director.post(`${API}/assignment-requests/${id}/approve`).expect(409);
  });

  it('decided 16/12/2026: a lead merged into another, or erased (PDP-6), cancels its request too', async () => {
    const [merged, keep] = [await lead(), await lead()];
    const mergedRequest = await ask([merged]);
    await director
      .post(`${API}/leads/merge`)
      .send({ keepId: keep, mergeId: merged })
      .expect(204);
    expect(await view(mergedRequest)).toMatchObject({
      status: 'CANCELLED',
      records: [expect.objectContaining({ id: merged, deleted: true })],
    });

    const erased = await lead();
    const erasedRequest = await ask([erased]);
    await remove(erased, 'PDP');
    expect(await view(erasedRequest)).toMatchObject({
      status: 'CANCELLED',
      records: [expect.objectContaining({ id: erased, deleted: true })],
    });
  });

  it('a request on a live lead is not touched, and another GA never sees these requests (TEN-7)', async () => {
    const live = await lead();
    const id = await ask([live]);
    await remove(await lead(), 'SOFT');
    expect(await view(id)).toMatchObject({
      status: 'PENDING',
      records: [expect.objectContaining({ id: live, deleted: false })],
    });
    expect(await view(id, director2)).toBeUndefined();
    await director2
      .post(`${API}/assignment-requests/${id}/approve`)
      .expect(404);
  });
});
