import type { INestApplication } from '@nestjs/common';
import { startApp, stopApp } from '../../../../../test/support/app.js';
import {
  demoEmail,
  seedDemoData,
} from '../../../../../test/support/demo-data.js';
import { ownerDb } from '../../../../../test/support/owner-db.js';
import { NotificationsService } from '../../delivery/notifications.service.js';
import { NotificationRetentionJob } from '../../retention/notification-retention.job.js';

const PASSWORD = 'demo-password-123';
const DAY_MS = 86_400_000;

/**
 * Section 4.4 and 18.7 (G7 stage 5): the nightly clean-up on the `maintenance` queue deletes
 * notifications older than 180 days and de-duplication keys older than 60 days (decided
 * 11/11/2026), in every GA, and keeps everything younger.
 */
describe('Notification retention (e2e)', () => {
  let app: INestApplication;
  const people: { tenantId: string; userId: string }[] = [];
  const now = new Date();
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);

  beforeAll(async () => {
    app = await startApp();
    await seedDemoData(app, PASSWORD);
    for (const ga of [1, 2]) {
      const { rows } = await ownerDb().query<{ id: string; tenant_id: string }>(
        `SELECT id, tenant_id FROM users WHERE email = $1`,
        [demoEmail(ga, 'fc')],
      );
      people.push({ tenantId: rows[0].tenant_id, userId: rows[0].id });
    }
  });

  afterAll(async () => {
    await stopApp(app);
  });

  it('deletes notifications past 180 days and notice keys past 60 days in every GA, and keeps the younger ones', async () => {
    for (const [index, { tenantId, userId }] of people.entries()) {
      for (const [age, link] of [
        [181, '/old'],
        [179, '/kept'],
      ] as const)
        await ownerDb().query(
          `INSERT INTO notifications (tenant_id, user_id, type, link, created_at)
           VALUES ($1, $2, 'TASK_DUE', $3, $4)`,
          [tenantId, userId, `${link}-${index}`, daysAgo(age)],
        );
      for (const [age, key] of [
        [61, 'test-retention:old'],
        [59, 'test-retention:kept'],
      ] as const)
        await ownerDb().query(
          `INSERT INTO notice_keys (tenant_id, key, created_at) VALUES ($1, $2, $3)`,
          [tenantId, key, daysAgo(age)],
        );
    }
    // More old keys than one chunk, so the clean-up has to loop
    await ownerDb().query(
      `INSERT INTO notice_keys (tenant_id, key, created_at)
       SELECT $1, 'test-retention:bulk:' || n, $2 FROM generate_series(1, 5001) n`,
      [people[0].tenantId, daysAgo(90)],
    );

    const job = app.get(NotificationRetentionJob);
    const run = await job.cleanup(now);
    expect(run).toEqual({ notifications: 2, noticeKeys: 2 + 5001 });

    const { rows: links } = await ownerDb().query<{ link: string }>(
      `SELECT link FROM notifications WHERE link LIKE '/old-%' OR link LIKE '/kept-%' ORDER BY link`,
    );
    expect(links.map((row) => row.link)).toEqual(['/kept-0', '/kept-1']);
    const { rows: keys } = await ownerDb().query<{
      tenant_id: string;
      key: string;
    }>(
      `SELECT tenant_id, key FROM notice_keys WHERE key LIKE 'test-retention:%' ORDER BY tenant_id, key`,
    );
    expect(keys).toEqual(
      people
        .map(({ tenantId }) => ({
          tenant_id: tenantId,
          key: 'test-retention:kept',
        }))
        .sort((a, b) => a.tenant_id.localeCompare(b.tenant_id)),
    );

    // A key still kept still stops the repeat it guards; a deleted one is free again
    const notifications = app.get(NotificationsService);
    const scope = { tenantId: people[0].tenantId };
    expect(await notifications.claim(scope, ['test-retention:kept'])).toEqual(
      new Set(),
    );
    expect(await notifications.claim(scope, ['test-retention:old'])).toEqual(
      new Set(['test-retention:old']),
    );

    // By age only: a second run has nothing left to delete
    expect(await job.cleanup(now)).toEqual({ notifications: 0, noticeKeys: 0 });
  });
});
