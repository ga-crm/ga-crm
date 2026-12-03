import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QUIET_HOURS,
  inQuietHours,
  minutesOfDay,
  morningRoundDue,
  quietHoursOf,
} from '../../settings/quiet-hours.rules.js';

const vn = (time: string) => new Date(`2026-11-11T${time}:00+07:00`);

/** Moved from notifications in G4 with the quiet-hours rule (docs/kien-truc-backend.md, 9.4). */
describe('quiet hours', () => {
  it('NTF-3: quiet hours run past midnight, in Vietnam time', () => {
    expect(minutesOfDay('07:30')).toBe(450);
    expect(minutesOfDay('7:30')).toBeNull();
    expect(inQuietHours(vn('22:00'), DEFAULT_QUIET_HOURS)).toBe(true);
    expect(inQuietHours(vn('06:00'), DEFAULT_QUIET_HOURS)).toBe(true);
    expect(inQuietHours(vn('07:30'), DEFAULT_QUIET_HOURS)).toBe(false);
    expect(inQuietHours(vn('12:00'), { from: '12:00', to: '13:00' })).toBe(
      true,
    );
    expect(quietHoursOf({ from: 'x' })).toEqual(DEFAULT_QUIET_HOURS);
  });

  it('SIG-2: the morning round starts when quiet hours end', () => {
    expect(morningRoundDue(vn('07:29'), DEFAULT_QUIET_HOURS)).toBe(false);
    expect(morningRoundDue(vn('07:30'), DEFAULT_QUIET_HOURS)).toBe(true);
    expect(morningRoundDue(vn('20:59'), DEFAULT_QUIET_HOURS)).toBe(true);
    expect(morningRoundDue(vn('21:30'), DEFAULT_QUIET_HOURS)).toBe(false);
  });
});
