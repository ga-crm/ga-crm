import { describe, expect, it } from 'vitest';
import { isNextMissed } from '../../care/lead-next-missed.rules.js';

const now = new Date('2026-12-22T09:00:00+07:00').getTime();
const at = (text: string) => new Date(`${text}+07:00`);
const lead = {
  assignedAgentCode: '00100004' as string | null,
  assignedAt: at('2026-12-01T09:00:00'),
  lastContactAt: at('2026-12-15T10:00:00') as Date | null,
  nextActionAt: at('2026-12-21T08:00:00') as Date | null,
  careStatus: 'CARING' as string | null,
  stage: 'CONTACTED' as const,
};

describe('isNextMissed (decided 22/12/2026)', () => {
  it('is missed once the promised day is over, in Vietnam days', () => {
    expect(isNextMissed(lead, now)).toBe(true);
    // 08:00 today has passed, but the promise holds until the day ends
    const today = { ...lead, nextActionAt: at('2026-12-22T08:00:00') };
    expect(isNextMissed(today, now)).toBe(false);
    expect(isNextMissed(today, at('2026-12-22T23:59:00').getTime())).toBe(false);
    expect(isNextMissed(today, at('2026-12-23T00:01:00').getTime())).toBe(true);
  });

  it('is kept by a care on the promised day, before its hour too, or after it', () => {
    for (const day of ['2026-12-21T07:00:00', '2026-12-22T08:30:00'])
      expect(isNextMissed({ ...lead, lastContactAt: at(day) }, now)).toBe(false);
    expect(
      isNextMissed({ ...lead, lastContactAt: at('2026-12-20T23:00:00') }, now),
    ).toBe(true);
    expect(isNextMissed({ ...lead, lastContactAt: null }, now)).toBe(true);
  });

  it('leaves out leads nobody holds, with no promise, over, won or refused', () => {
    expect(isNextMissed({ ...lead, assignedAgentCode: null }, now)).toBe(false);
    expect(isNextMissed({ ...lead, nextActionAt: null }, now)).toBe(false);
    for (const stage of ['ISSUED', 'LOST'] as const)
      expect(isNextMissed({ ...lead, stage }, now)).toBe(false);
    for (const careStatus of ['WON', 'DROPPED', 'NOT_INTERESTED'])
      expect(isNextMissed({ ...lead, careStatus }, now)).toBe(false);
    expect(isNextMissed({ ...lead, careStatus: null }, now)).toBe(true);
  });

  it('is not the fault of an agent given the lead after the promised day', () => {
    const given = (day: string) => ({ ...lead, assignedAt: at(day) });
    expect(isNextMissed(given('2026-12-22T08:00:00'), now)).toBe(false);
    // Given later in the promised day itself, the day is still theirs to keep
    expect(isNextMissed(given('2026-12-21T10:00:00'), now)).toBe(true);
  });
});
