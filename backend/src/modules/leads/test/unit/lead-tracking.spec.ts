import { describe, expect, it } from 'vitest';
import { trackingPeriods } from '../../list/lead-tracking.rules.js';

/** Decided 15/12/2026 (owner): the tracking sheet counts new leads today, this week and this month. */
describe('trackingPeriods', () => {
  it('starts the week on Monday and the month on its first day', () => {
    // Tuesday 15/12/2026
    expect(trackingPeriods('2026-12-15')).toEqual({
      today: '2026-12-15',
      weekStart: '2026-12-14',
      monthStart: '2026-12-01',
    });
  });

  it('a Monday starts its own week, and a Sunday belongs to the week before it', () => {
    expect(trackingPeriods('2026-12-14').weekStart).toBe('2026-12-14');
    expect(trackingPeriods('2026-12-20').weekStart).toBe('2026-12-14');
  });

  it('a week may start in the month before', () => {
    // Friday 01/01/2027: the week began on Monday 28/12/2026
    expect(trackingPeriods('2027-01-01')).toEqual({
      today: '2027-01-01',
      weekStart: '2026-12-28',
      monthStart: '2027-01-01',
    });
  });
});
