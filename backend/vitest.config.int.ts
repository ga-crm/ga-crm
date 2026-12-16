import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    // A module keeps its e2e specs in its own test/e2e folder; backend/test holds the suites that
    // cross modules (docs/kien-truc-backend.md, section 7)
    include: [
      'test/**/*.int-spec.ts',
      'test/**/*.e2e-spec.ts',
      'src/modules/*/test/e2e/**/*.e2e-spec.ts',
    ],
    // Spec files run in parallel, each worker on its own database, Redis database and bucket
    // (test/support/load-env.ts). Four matches the cores of the GitHub runner; INT_WORKERS overrides.
    fileParallelism: true,
    maxWorkers: Number(process.env.INT_WORKERS ?? 4),
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Its own database, never the dev data. DATABASE_*_URL expand from PG_DB (config/load-env.ts);
    // each worker turns these into its own names (ga_crm_w1_test, Redis 15, ga-crm-test-w1...).
    // MFA is forced only in the suite that tests it (modules/auth/test/e2e/mfa.e2e-spec.ts)
    // Redis database 15, never the dev data in database 0; suites that use it flush it first
    env: {
      NODE_ENV: 'test',
      PG_DB: 'ga_crm_test',
      MFA_ENFORCE: 'false',
      REDIS_URL: 'redis://localhost:6380/15',
      // Empty means "not set": the BullMQ queues use REDIS_URL above, not the dev queue Valkey of
      // .env (QUEUE_REDIS_URL), which CI does not start
      QUEUE_REDIS_URL: '',
      // Its own bucket on the local MinIO, created on start and emptied by the suites that use it
      S3_BUCKET: 'ga-crm-test',
      // No monitoring store whatever the local .env says: the page answers `off` (its suite)
      METRICS_URL: '',
      // Cheap scrypt for the accounts every suite seeds; production cost stays (common/crypto.ts)
      PASSWORD_HASH_FAST: 'true',
    },
    setupFiles: ['./test/support/load-env.ts'],
  },
});
