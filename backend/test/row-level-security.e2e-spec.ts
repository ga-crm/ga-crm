import type { INestApplication } from '@nestjs/common';
import { startApp, stopApp } from './support/app.js';
import { ownerDb } from './support/owner-db.js';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { seedDemoData } from './support/demo-data.js';

const PASSWORD = 'demo-password-123';

/**
 * TEN-2 for every table of every module, so it stays with the suites that cross modules
 * (docs/kien-truc-backend.md, section 7). Moved from auth.e2e-spec.ts in G4.
 */
describe('Row-level security on every table (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await startApp();

    await seedDemoData(app, PASSWORD);
  });

  afterAll(async () => {
    await stopApp(app);
  });

  describe('TEN: tenant isolation', () => {
    it('TEN-2: every table with tenant data is under forced row-level security and refuses unpinned queries', async () => {
      // Tables without a tenant_id, each for a reason
      const exempt = new Set([
        // Sign-in counters: no tenant is known yet; only crm_platform reaches them
        'login_attempts',
        // The reminder rounds' lease (TASK-7): one per job, for all GAs; only crm_platform
        'job_locks',
        // The Platform Admin's switches (USER-16): one row for every GA; only crm_platform
        'platform_settings',
        // TENANT-5: the DLVN product catalogue every GA reads; only crm_platform writes
        'products',
        // Provinces and communes after 1/7/2025: reference data every GA reads; only migrations write
        'provinces',
        'wards',
        // TypeORM's own bookkeeping
        'migrations',
      ]);
      const { rows } = await ownerDb().query<{
        table: string;
        tenant: boolean;
        rls: boolean;
        forced: boolean;
      }>(
        `SELECT c.relname AS table, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced,
                EXISTS (SELECT 1 FROM information_schema.columns k
                         WHERE k.table_name = c.relname AND k.column_name = 'tenant_id') AS tenant
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relkind = 'r'`,
      );
      expect(rows.length).toBeGreaterThan(5);
      const raw = app.get<DataSource>(getDataSourceToken());
      for (const row of rows) {
        if (row.table === 'migrations') continue;
        expect(
          row.rls && row.forced,
          `${row.table} is not under forced RLS`,
        ).toBe(true);
        if (!row.tenant) {
          expect(
            exempt.has(row.table) ||
              ['tenants', 'audit_chains'].includes(row.table),
            `${row.table} has no tenant_id`,
          ).toBe(true);
          continue;
        }
        await expect(
          raw.query(`SELECT 1 FROM ${row.table} LIMIT 1`),
          `${row.table} accepted a query without a tenant`,
        ).rejects.toThrow();
      }
    });
  });
});
