import { UnrecoverableError } from 'bullmq';
import { describe, expect, it } from 'vitest';
import { isFinalFailure, jobFailureOf, redactMessage } from './job-failures.js';

const TENANT = '019a0000-0000-7000-8000-000000000001';

describe('Job failures (docs/thiet-ke-he-thong.md section 8.2)', () => {
  it('only a job BullMQ gave up on counts: one that goes back for another try is left out', () => {
    expect(isFinalFailure({ finishedOn: 1_765_000_000_000 })).toBe(true);
    expect(isFinalFailure({})).toBe(false);
    expect(
      jobFailureOf(
        'notifications',
        { id: 'outbox-1', name: 'x', attemptsMade: 2 },
        new Error('boom'),
      ),
    ).toBeNull();
  });

  it('keeps the queue, the job, the GA id and the error kind, nothing else of the data', () => {
    const error = Object.assign(
      new Error(
        'duplicate key value violates unique constraint "leads_phone_key"',
      ),
      {
        name: 'QueryFailedError',
        driverError: { code: '23505' },
      },
    );
    const failure = jobFailureOf(
      'notifications',
      {
        id: 'outbox-42',
        name: 'notification.requested',
        data: {
          tenantId: TENANT,
          payload: { phone: '0912345678', fullName: 'Nguyễn Văn A' },
        },
        attemptsMade: 5,
        finishedOn: 1,
      },
      error,
    );
    expect(failure).toEqual({
      queue: 'notifications',
      jobName: 'notification.requested',
      jobId: 'outbox-42',
      scheduled: false,
      tenantId: TENANT,
      attempts: 5,
      errorClass: 'QueryFailedError',
      errorCode: '23505',
      message: 'duplicate key value violates unique constraint "…"',
    });
    expect(JSON.stringify(failure)).not.toMatch(/0912345678|Nguyễn/);
  });

  it("a scheduler's rounds share one row under the scheduler's id; a tenant id that is not an id is dropped", () => {
    const failure = jobFailureOf(
      'reminders',
      {
        id: 'repeat:abc:1765000000000',
        name: 'reminders',
        repeatJobKey: 'reminders',
        data: { tenantId: 'GA-1' },
        attemptsMade: 1,
        finishedOn: 1,
      },
      new UnrecoverableError('stop'),
    );
    expect(failure).toEqual(
      expect.objectContaining({
        jobId: 'reminders',
        scheduled: true,
        tenantId: null,
        errorClass: 'UnrecoverableError',
        errorCode: null,
      }),
    );
  });

  it('the message loses quoted values, e-mail addresses and long numbers, keeps ids, and stays short', () => {
    const id = '019a1234-5678-7abc-8def-0123456789ab';
    expect(
      redactMessage(
        `Lead ${id}: phone 0912 345 678 or +84912345678, mail an.nguyen@example.vn, name 'Trần Thị B', ID 001203004567, attempt 3 of 5`,
      ),
    ).toBe(
      `Lead ${id}: phone <number> or <number>, mail <email>, name "…", ID <number>, attempt 3 of 5`,
    );
    expect(
      redactMessage('Lead Nguyễn Văn Bình failed in Hà Nội: Cần gọi lại'),
    ).toBe('Lead <text> failed in <text>');
    expect(redactMessage('x'.repeat(1_000))).toHaveLength(300);
    expect(redactMessage('  ')).toBe('(no message)');
    expect(
      jobFailureOf(
        'ai',
        { name: 'x', attemptsMade: 1, finishedOn: 1 },
        'a string thrown',
      ),
    ).toEqual(
      expect.objectContaining({
        jobId: '(none)',
        errorClass: 'string',
        message: 'a string thrown',
      }),
    );
  });
});
