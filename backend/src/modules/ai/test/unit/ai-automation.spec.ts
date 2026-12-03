import { describe, expect, it } from 'vitest';
import { DEFAULT_QUIET_HOURS } from '../../../tenants/settings/quiet-hours.rules.js';
import { dueAutomations, vietnamWeekday } from '../../automation/ai-automation.rules.js';

/** An instant given in Vietnam time (UTC+7). */
const vn = (local: string) => new Date(`${local}+07:00`);

describe('decided 30/11/2026: when the assistant works on its own', () => {
  it('reads the weekday in Vietnam time', () => {
    // Monday 01/12/2026 06:30 in Vietnam is still Sunday in UTC
    expect(vietnamWeekday(vn('2026-11-30T06:30:00'))).toBe(1);
  });

  it('starts the morning brief and care wishes when the quiet hours end, weekdays for the brief', () => {
    expect(dueAutomations(vn('2026-11-30T07:00:00'), DEFAULT_QUIET_HOURS)).toEqual({
      morning: false,
      care: false,
      weekly: false,
    });
    expect(dueAutomations(vn('2026-11-30T08:00:00'), DEFAULT_QUIET_HOURS)).toEqual({
      morning: true,
      care: true,
      weekly: false,
    });
    // Saturday: wishes yes, brief no
    expect(dueAutomations(vn('2026-12-05T09:00:00'), DEFAULT_QUIET_HOURS)).toMatchObject({
      morning: false,
      care: true,
    });
  });

  it('reviews the week on Friday from 17:00, never in quiet hours', () => {
    expect(dueAutomations(vn('2026-12-04T16:59:00'), DEFAULT_QUIET_HOURS).weekly).toBe(false);
    expect(dueAutomations(vn('2026-12-04T17:00:00'), DEFAULT_QUIET_HOURS).weekly).toBe(true);
    expect(dueAutomations(vn('2026-12-04T21:30:00'), DEFAULT_QUIET_HOURS).weekly).toBe(false);
    expect(dueAutomations(vn('2026-12-03T18:00:00'), DEFAULT_QUIET_HOURS).weekly).toBe(false);
  });
});
