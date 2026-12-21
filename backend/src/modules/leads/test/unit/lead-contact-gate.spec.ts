import { describe, expect, it } from 'vitest';
import {
  loggedStage,
  numbersMissing,
} from '../../pipeline/lead-update.rules.js';
import { isUnlogged } from '../../shared/lead.rules.js';

const at = new Date('2026-12-20T03:00:00Z');

// Decided 20/12/2026 (owner): past "Mới" a lead must have a contact logged
describe('the contact gate', () => {
  it('flags a held lead past "Mới" with no contact logged', () => {
    const held = { assignedAgentCode: '00100005', lastContactAt: null };
    expect(isUnlogged({ ...held, stage: 'CONTACTED' })).toBe(true);
    expect(isUnlogged({ ...held, stage: 'SUBMITTED' })).toBe(true);
    expect(isUnlogged({ ...held, stage: 'NEW' })).toBe(false);
    expect(isUnlogged({ ...held, stage: 'LOST' })).toBe(false);
    expect(isUnlogged({ ...held, stage: 'MET', lastContactAt: at })).toBe(
      false,
    );
    expect(
      isUnlogged({
        assignedAgentCode: null,
        lastContactAt: null,
        stage: 'MET',
      }),
    ).toBe(false);
  });

  it('refuses a stage picked by hand until a contact is logged', () => {
    const lead = { stage: 'NEW' as const, lastContactAt: null };
    expect(loggedStage(lead, 'MET', 'MET')).toBeNull();
    expect(loggedStage(lead, 'LOST', 'LOST')).toBe('LOST');
    expect(loggedStage({ ...lead, lastContactAt: at }, 'MET', 'MET')).toBe(
      'MET',
    );
  });

  it('keeps a lead at "Mới" when its interest or care result would move it', () => {
    const lead = { stage: 'NEW' as const, lastContactAt: null };
    expect(loggedStage(lead, 'CONTACTED', undefined)).toBe('NEW');
    expect(
      loggedStage({ ...lead, lastContactAt: at }, 'CONTACTED', undefined),
    ).toBe('CONTACTED');
    // A won lead moves on, flagged until a contact is logged
    expect(loggedStage(lead, 'SUBMITTED', undefined)).toBe('SUBMITTED');
    // A lost lead cared for again comes back, flagged until a contact is logged
    expect(
      loggedStage(
        { stage: 'LOST', lastContactAt: null },
        'CONTACTED',
        undefined,
      ),
    ).toBe('CONTACTED');
  });
});

describe('numbersMissing (LEAD-11, LEAD-19)', () => {
  const lead = {
    stage: 'PROPOSAL' as const,
    careStatus: null,
    applicationNo: null,
    policyNo: null,
  };
  it('decided 21/12/2026: a move to SUBMITTED by hand needs the application number', () => {
    expect(numbersMissing('SUBMITTED', lead)).toBe('application_required');
    expect(
      numbersMissing('SUBMITTED', { ...lead, policyNo: '700000001' }),
    ).toBe('application_required');
    expect(
      numbersMissing('SUBMITTED', { ...lead, applicationNo: 'HS1234' }),
    ).toBeNull();
    expect(
      numbersMissing('SUBMITTED', {
        ...lead,
        stage: 'SUBMITTED',
        careStatus: 'WON',
        policyNo: '700000001',
      }),
    ).toBeNull();
  });
  it('LEAD-11: a won lead still needs an application or a policy number', () => {
    expect(numbersMissing(undefined, { ...lead, careStatus: 'WON' })).toBe(
      'won_needs_numbers',
    );
    expect(
      numbersMissing(undefined, {
        ...lead,
        careStatus: 'WON',
        policyNo: '700000001',
      }),
    ).toBeNull();
  });
});
