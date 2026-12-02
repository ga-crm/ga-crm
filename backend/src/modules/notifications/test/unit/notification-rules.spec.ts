import { describe, expect, it } from 'vitest';
import { nextDayMonths, wantsInApp } from '../../shared/notification.rules.js';

describe('notification rules', () => {
  it('NTF-3: everything is on until the user turns it off', () => {
    expect(wantsInApp(undefined, 'LEAD_ASSIGNED')).toBe(true);
    expect(
      wantsInApp({ LEAD_ASSIGNED: { inApp: false } }, 'LEAD_ASSIGNED'),
    ).toBe(false);
    expect(wantsInApp({ LEAD_ASSIGNED: { inApp: false } }, 'TASK_DUE')).toBe(
      true,
    );
  });

  it('SIG-2: birthdays in the next 3 days cross month ends', () => {
    expect(nextDayMonths('2026-11-29', 3)).toEqual([
      '29/11',
      '30/11',
      '01/12',
      '02/12',
    ]);
  });
});
