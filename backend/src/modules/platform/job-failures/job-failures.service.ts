import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException, notFound } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import {
  jobFailurePage,
  lockJobFailure,
} from '../../../core/queue/job-failures.queries.js';
import type { JobFailureRow } from '../../../core/queue/job-failures.js';
import { requestJobRetry } from '../../../core/queue/job-retry.js';
import { FAILED_JOBS_KEPT_MS } from '../../../core/queue/queue.service.js';
import { isQueue } from '../../../core/queue/queues.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { tenantLabels } from './job-failure-tenants.queries.js';
import type {
  JobFailuresPageDto,
  ListJobFailuresQueryDto,
} from './job-failures.dto.js';
import { retryRefusal } from './job-failures.rules.js';
import { toJobFailureDto } from './job-failures.view.js';

/** `job_failures.id` is a bigint; anything else names no row. */
const FAILURE_ID = /^[1-9]\d{0,17}$/;

/**
 * Section 8.2: the Platform Admin's console of background jobs that failed for good. `job_failures`
 * belongs to core and has no tenant, so it is read and changed through core's functions on the
 * platform connection (TEN-6, reason platform-console), and every read and retry is audited in the
 * platform's chain, in the same transaction (AUD-3).
 */
@Injectable()
export class JobFailuresConsoleService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly audit: AuditService,
  ) {}

  /** The latest failures first, optionally of one queue. Audited as a cross-tenant read. */
  async list(
    actor: Actor,
    query: ListJobFailuresQueryDto,
    now = new Date(),
  ): Promise<JobFailuresPageDto> {
    return this.platformDb.run('platform-console', async (db) => {
      const { rows, total } = await jobFailurePage(db, {
        queue: query.queue,
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      });
      const tenants = await tenantLabels(db, [
        ...new Set(rows.flatMap((row) => (row.tenantId ? [row.tenantId] : []))),
      ]);
      // TEN-6: the rows name the GAs the jobs worked for
      await this.audit.record(
        {
          tenantId: null,
          userId: actor.id,
          action: AuditAction.CrossTenantRead,
          entity: 'job_failure',
          meta: {
            queue: query.queue ?? null,
            page: query.page,
            rows: rows.length,
          },
        },
        db,
      );
      return {
        items: rows.map((row) =>
          toJobFailureDto(
            row,
            (row.tenantId && tenants.get(row.tenantId)) || null,
            refusalOf(row, now),
          ),
        ),
        page: query.page,
        pageSize: query.pageSize,
        total,
      };
    });
  }

  /**
   * Asks the worker to run the job again (it answers 202: the worker acts about a second later and
   * records RETRIED or GONE on the row). 409 with the reason when it cannot be retried.
   */
  async retry(actor: Actor, id: string, now = new Date()): Promise<void> {
    if (!FAILURE_ID.test(id)) throw notFound();
    await this.platformDb.run('platform-console', async (db) => {
      const row = await lockJobFailure(db, id);
      if (!row) throw notFound();
      const refusal = refusalOf(row, now);
      if (refusal) throw new ApiException(HttpStatus.CONFLICT, refusal);
      await requestJobRetry(db, row, now);
      await this.audit.record(
        {
          tenantId: null,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'job_failure',
          entityId: row.id,
          meta: { retry: true, queue: row.queue, jobName: row.jobName },
        },
        db,
      );
    });
  }
}

function refusalOf(row: JobFailureRow, now: Date) {
  return retryRefusal(
    { ...row, queueKnown: isQueue(row.queue) },
    now,
    FAILED_JOBS_KEPT_MS,
  );
}
