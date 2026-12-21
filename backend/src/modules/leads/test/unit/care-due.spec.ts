import { describe, expect, it } from 'vitest';
import { isCareDue } from '../../shared/lead.rules.js';

const DAY = 86_400_000;
const now = new Date('2026-12-22T03:00:00Z').getTime();
const ago = (days: number) => new Date(now - days * DAY);
const cadences = new Map([
  ['HIGH_POTENTIAL', 2],
  ['LOW_POTENTIAL', 30],
  ['CARING', 3],
]);
const lead = {
  assignedAgentCode: '00100004',
  assignedAt: ago(40),
  lastContactAt: ago(3),
  careStatus: 'HIGH_POTENTIAL' as string | null,
  stage: 'PROPOSAL',
};

describe('isCareDue (decided 22/12/2026)', () => {
  it('a lead past the cadence of its care result since its last logged care', () => {
    expect(isCareDue(lead, cadences, now)).toBe(true);
    expect(isCareDue({ ...lead, lastContactAt: ago(1) }, cadences, now)).toBe(
      false,
    );
    expect(
      isCareDue({ ...lead, careStatus: 'LOW_POTENTIAL' }, cadences, now),
    ).toBe(false);
  });
  it('no care result yet goes by "Đang chăm sóc", counted from the assignment before any care', () => {
    const fresh = { ...lead, careStatus: null, lastContactAt: null };
    expect(isCareDue({ ...fresh, assignedAt: ago(4) }, cadences, now)).toBe(
      true,
    );
    expect(isCareDue({ ...fresh, assignedAt: ago(2) }, cadences, now)).toBe(
      false,
    );
  });
  it('a reassignment restarts the days', () => {
    expect(isCareDue({ ...lead, assignedAt: ago(1) }, cadences, now)).toBe(
      false,
    );
  });
  it('never for a result without a cadence, a lead nobody holds, or a lost lead', () => {
    expect(isCareDue({ ...lead, careStatus: 'WON' }, cadences, now)).toBe(
      false,
    );
    expect(isCareDue({ ...lead, assignedAgentCode: null }, cadences, now)).toBe(
      false,
    );
    expect(isCareDue({ ...lead, stage: 'LOST' }, cadences, now)).toBe(false);
  });
});
