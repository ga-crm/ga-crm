import { loadRootEnv } from '../../src/config/load-env.js';

// Tests run with the account switcher off whatever the local .env says; its own suite turns it on
process.env.DEV_ACCOUNT_SWITCHER ??= 'false';

// The integration suite runs its spec files in parallel (vitest.config.int.ts). Each worker gets a
// database, a Redis database and a bucket of its own, so a suite that resets or flushes them never
// touches another worker's. VITEST_POOL_ID is 1..maxWorkers and stays the same for a worker.
const worker = Number(process.env.VITEST_POOL_ID ?? 1);
if (process.env.PG_DB === 'ga_crm_test') {
  if (worker > 8) throw new Error('At most 8 integration workers (Redis databases 8 to 15)');
  process.env.PG_DB = `ga_crm_w${worker}_test`;
  process.env.REDIS_URL = process.env.REDIS_URL!.replace(/\/15$/, `/${16 - worker}`);
  process.env.S3_BUCKET = `ga-crm-test-w${worker}`;
}
loadRootEnv();
