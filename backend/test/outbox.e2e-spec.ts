import type { INestApplication } from '@nestjs/common';
import { OutboxRelayJob } from '../src/core/outbox/outbox-relay.job.js';
import { OutboxTopics } from '../src/core/outbox/outbox-topics.service.js';
import type { OutboxMessageData } from '../src/core/outbox/outbox.queries.js';
import { enqueue } from '../src/core/persistence/outbox.js';
import { TenantDb } from '../src/core/tenancy/tenant-db.js';
import { NotificationsService } from '../src/modules/notifications/notifications.api.js';
import { startApp, stopApp } from './support/app.js';
import { demoEmail, seedDemoData } from './support/demo-data.js';
import { drainOutbox } from './support/outbox.js';
import { ownerDb } from './support/owner-db.js';

const PASSWORD = 'demo-password-123';
const LINK = '/leads?tab=outbox-test';

/**
 * docs/thiet-ke-he-thong.md sections 2.2, 5.4 and 5.5 (G7 stage 2): a request asks for its
 * notifications in its own transaction through the outbox; the relay hands the rows on once, in
 * order, and puts them back when the queue fails; the notifications queue makes each message's
 * notifications once however often it runs. The relay is called here with its own `publish`, as
 * the drainOutbox test helper does; test/worker.e2e-spec.ts runs it through BullMQ.
 */
describe('Outbox relay (e2e)', () => {
  let app: INestApplication;
  let relay: OutboxRelayJob;
  let tenantId: string;
  let fcId: string;
  let otherGaFcId: string;

  const pending = async () =>
    (
      await ownerDb().query<{ topic: string }>(
        `SELECT topic FROM outbox WHERE published_at IS NULL ORDER BY id`,
      )
    ).rows.map((row) => row.topic);
  const made = async () =>
    (
      await ownerDb().query<{ user_id: string }>(
        `SELECT user_id FROM notifications WHERE link = $1`,
        [LINK],
      )
    ).rows.map((row) => row.user_id);
  const collect = async () => {
    const messages: OutboxMessageData[] = [];
    await relay.relay(async (message) => {
      messages.push(message);
    });
    return messages;
  };

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    // What the demo data asked for, out of the way
    await drainOutbox(app);
    relay = app.get(OutboxRelayJob);
    const user = async (ga: number) =>
      (
        await ownerDb().query<{ id: string; tenant_id: string }>(
          `SELECT id, tenant_id FROM users WHERE email = $1`,
          [demoEmail(ga, 'fc')],
        )
      ).rows[0];
    const fc = await user(1);
    [fcId, tenantId] = [fc.id, fc.tenant_id];
    otherGaFcId = (await user(2)).id;
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('section 2.2: a change that rolls back asks for nothing; one that commits leaves one row of ids', async () => {
    const notifications = app.get(NotificationsService);
    const scope = { tenantId };
    const input = { type: 'LEAD_ASSIGNED' as const, data: { count: 2 }, link: LINK };
    await expect(
      app.get(TenantDb).run(scope, async (db) => {
        await notifications.notifyLater(scope, [fcId], input, db);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(await pending()).toEqual([]);

    await notifications.notifyLater(scope, [fcId, fcId, 'not-an-id'], input);
    const { rows } = await ownerDb().query<{ tenant_id: string; payload: unknown }>(
      `SELECT tenant_id, payload FROM outbox WHERE published_at IS NULL`,
    );
    expect(rows).toEqual([
      {
        tenant_id: tenantId,
        payload: { userIds: [fcId], type: 'LEAD_ASSIGNED', data: { count: 2 }, link: LINK },
      },
    ]);
    // Nothing is made until the worker runs it
    expect(await made()).toEqual([]);
  });

  it('section 5.4: the relay takes declared topics in order and once; a failed publish puts them back', async () => {
    await app.get(TenantDb).run({ tenantId }, (db) =>
      enqueue(
        db,
        { tenantId, topic: 'not.declared', payload: {} },
        {
          tenantId,
          topic: 'notification.requested',
          payload: { userIds: [otherGaFcId], type: 'LEAD_ASSIGNED', data: {}, link: LINK },
        },
      ),
    );
    await expect(
      relay.relay(() => Promise.reject(new Error('queue down'))),
    ).rejects.toThrow('queue down');
    expect(await pending()).toEqual([
      'notification.requested',
      'not.declared',
      'notification.requested',
    ]);

    const messages = await collect();
    expect(messages.map((message) => message.topic)).toEqual([
      'notification.requested',
      'notification.requested',
    ]);
    expect(BigInt(messages[0].id) < BigInt(messages[1].id)).toBe(true);
    expect(await collect()).toEqual([]);
    // A topic no process here declares waits for a release that does
    expect(await pending()).toEqual(['not.declared']);

    // Section 5.5: a job that runs twice makes its notifications once
    const topics = app.get(OutboxTopics);
    await topics.handleHere(messages[0]);
    await topics.handleHere(messages[0]);
    expect(await made()).toEqual([fcId]);
    // NTF-5 + TEN-7: a user of another GA named in GA-1's message receives nothing
    await expect(topics.handleHere(messages[1])).resolves.toBe(0);
    expect(await made()).toEqual([fcId]);
  });

  it('maintenance: rows relayed more than 7 days ago are deleted; newer and waiting rows stay', async () => {
    await ownerDb().query(
      `UPDATE outbox SET published_at = now() - interval '8 days'
        WHERE id = (SELECT min(id) FROM outbox WHERE published_at IS NOT NULL)`,
    );
    await expect(relay.cleanup()).resolves.toBe(1);
    const { rows } = await ownerDb().query<{ relayed: boolean }>(
      `SELECT published_at IS NOT NULL AS relayed FROM outbox ORDER BY id`,
    );
    expect(rows).toEqual([{ relayed: false }, { relayed: true }]);
  });
});
