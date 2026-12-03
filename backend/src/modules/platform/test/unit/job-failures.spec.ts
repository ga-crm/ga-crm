import { describe, expect, it } from 'vitest';
import type { JobFailureRow } from '../../../../core/queue/job-failures.js';
import { retryRefusal, retryState } from '../../job-failures/job-failures.rules.js';
import type { RetryFacts } from '../../job-failures/job-failures.rules.js';
import { toJobFailureDto } from '../../job-failures/job-failures.view.js';

const DAY = 24 * 3600_000;
const KEPT = 7 * DAY;
const NOW = new Date('2026-12-03T10:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);

const facts = (extra: Partial<RetryFacts> = {}): RetryFacts => ({
  scheduled: false,
  tenantId: '019a0000-0000-7000-8000-000000000001',
  queue: 'notifications',
  queueKnown: true,
  lastFailedAt: ago(DAY),
  retryStatus: null,
  retriedAt: null,
  ...extra,
});

describe('Job failures console (docs/thiet-ke-he-thong.md section 8.2)', () => {
  it('a job a request added, failed within the week and never retried, can run again', () => {
    expect(retryRefusal(facts(), NOW, KEPT)).toBeNull();
    expect(retryRefusal(facts({ lastFailedAt: ago(KEPT) }), NOW, KEPT)).toBeNull();
  });

  it("a scheduler's round is never retried by hand: the next round runs anyway", () => {
    expect(retryRefusal(facts({ scheduled: true, tenantId: null }), NOW, KEPT)).toBe('job_scheduled_round');
  });

  it('a failure older than Redis keeps failed jobs (7 days) is gone', () => {
    expect(retryRefusal(facts({ lastFailedAt: ago(KEPT + 1) }), NOW, KEPT)).toBe('job_gone');
  });

  it('a job without a GA, or of a queue this release no longer has, is not retryable', () => {
    expect(retryRefusal(facts({ tenantId: null }), NOW, KEPT)).toBe('job_not_retryable');
    expect(retryRefusal(facts({ queueKnown: false }), NOW, KEPT)).toBe('job_not_retryable');
    // A failed import is already closed, so its job would only fail again
    expect(retryRefusal(facts({ queue: 'imports' }), NOW, KEPT)).toBe('job_not_retryable');
  });

  it('one retry at a time; a job that ran again waits until it fails again', () => {
    const pending = facts({ retryStatus: 'PENDING' });
    expect(retryState(pending)).toBe('PENDING');
    expect(retryRefusal(pending, NOW, KEPT)).toBe('job_already_retried');

    const retried = facts({ lastFailedAt: ago(DAY), retryStatus: 'RETRIED', retriedAt: ago(DAY / 2) });
    expect(retryState(retried)).toBe('RETRIED');
    expect(retryRefusal(retried, NOW, KEPT)).toBe('job_already_retried');

    const again = facts({ lastFailedAt: ago(DAY / 4), retryStatus: 'RETRIED', retriedAt: ago(DAY / 2) });
    expect(retryState(again)).toBe('FAILED_AGAIN');
    expect(retryRefusal(again, NOW, KEPT)).toBeNull();
  });

  it('a job the worker found gone stays gone, unless the same job failed again since', () => {
    const gone = facts({ retryStatus: 'GONE', retriedAt: ago(DAY / 2) });
    expect(retryState(gone)).toBe('GONE');
    expect(retryRefusal(gone, NOW, KEPT)).toBe('job_gone');
    expect(retryState({ ...gone, lastFailedAt: ago(DAY / 4) })).toBe('FAILED_AGAIN');
  });

  it('the view says whether and why a job can run again, and where its last retry stands', () => {
    const row: JobFailureRow = {
      id: '7',
      queue: 'notifications',
      jobName: 'notification.requested',
      jobId: 'outbox-12',
      scheduled: false,
      tenantId: '019a0000-0000-7000-8000-000000000001',
      attempts: 5,
      failures: 1,
      errorClass: 'Error',
      errorCode: null,
      message: 'boom',
      firstFailedAt: ago(DAY),
      lastFailedAt: ago(DAY),
      retryStatus: 'PENDING',
      retryRequestedAt: ago(1000),
      retriedAt: null,
    };
    const tenant = { id: row.tenantId!, name: 'GA 1', gaCode: 'GA-1' };
    const dto = toJobFailureDto(row, tenant, 'job_already_retried');
    expect(dto).toMatchObject({
      id: '7',
      tenant,
      canRetry: false,
      retryRefusal: 'job_already_retried',
      retry: { status: 'PENDING', requestedAt: ago(1000), doneAt: null },
    });
    expect(toJobFailureDto({ ...row, retryStatus: null, retryRequestedAt: null }, null, null)).toMatchObject({
      canRetry: true,
      retryRefusal: null,
      retry: null,
      tenant: null,
    });
  });
});
