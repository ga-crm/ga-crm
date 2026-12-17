import {
  careTimeOk,
  dueDayOf,
  lateDaysOf,
  leadChangesOf,
  needsNextContact,
  nextContactAt,
} from '../../care/care-log.rules.js';

describe('care log rules (decided 17/12/2026)', () => {
  it('rule 13: a span falls due on its last day, a Sunday moves to Monday', () => {
    // 17/12/2026 is a Thursday
    expect(dueDayOf('TODAY', '2026-12-17')).toBe('2026-12-17');
    expect(dueDayOf('TOMORROW', '2026-12-17')).toBe('2026-12-18');
    expect(dueDayOf('DAYS_3', '2026-12-17')).toBe('2026-12-21'); // Sunday 20th moves to Monday
    expect(dueDayOf('WEEK_1', '2026-12-17')).toBe('2026-12-24');
    expect(dueDayOf('WEEK_2', '2026-12-31')).toBe('2027-01-14');
  });

  it('rule 13: the next contact falls due at 08:00 Vietnam time unless a time is given', () => {
    expect(nextContactAt('2026-12-24').toISOString()).toBe('2026-12-24T01:00:00.000Z');
    expect(nextContactAt('2026-12-24', '14:30').toISOString()).toBe('2026-12-24T07:30:00.000Z');
  });

  it('rule 14: on time until the end of the promised day (Vietnam), then late by whole days', () => {
    const promised = new Date('2026-12-24T01:00:00Z');
    expect(lateDaysOf(null, new Date())).toBeNull();
    expect(lateDaysOf(promised, new Date('2026-12-20T03:00:00Z'))).toBe(0);
    expect(lateDaysOf(promised, new Date('2026-12-24T16:59:00Z'))).toBe(0); // 23:59 in Vietnam
    expect(lateDaysOf(promised, new Date('2026-12-24T17:00:00Z'))).toBe(1); // 00:00 the next day
    expect(lateDaysOf(promised, new Date('2026-12-27T05:00:00Z'))).toBe(3);
  });

  it('rule 11: what a result changes on the lead', () => {
    expect(leadChangesOf('NO_ANSWER', { interest: null, stage: 'NEW' })).toEqual({ interest: 'NOT_REACHED' });
    expect(leadChangesOf('NO_ANSWER', { interest: 'LIFE', stage: 'CONTACTED' })).toEqual({});
    expect(leadChangesOf('TALKED', { interest: null, stage: 'CONTACTED' })).toEqual({});
    expect(leadChangesOf('APPOINTMENT', { interest: null, stage: 'CONTACTED' })).toEqual({ stage: 'APPOINTMENT' });
    // Never back from a proposal
    expect(leadChangesOf('APPOINTMENT', { interest: 'LIFE', stage: 'PROPOSAL' })).toEqual({});
    expect(leadChangesOf('REFUSED', { interest: 'LIFE', stage: 'MET' })).toEqual({ interest: 'NOT_INTERESTED' });
  });

  it('rule 12: a refusal or a finished lead needs no next contact', () => {
    expect(needsNextContact('TALKED', 'CONTACTED')).toBe(true);
    expect(needsNextContact('REFUSED', 'CONTACTED')).toBe(false);
    expect(needsNextContact('TALKED', 'ISSUED')).toBe(false);
    expect(needsNextContact('NO_ANSWER', 'LOST')).toBe(false);
  });

  it('rule 9: written up to 7 days after it happened, never ahead', () => {
    const now = new Date('2026-12-17T10:00:00Z');
    expect(careTimeOk(new Date('2026-12-10T10:00:00Z'), now)).toBe(true);
    expect(careTimeOk(new Date('2026-12-10T09:59:00Z'), now)).toBe(false);
    expect(careTimeOk(new Date('2026-12-17T10:30:00Z'), now)).toBe(false);
  });
});
