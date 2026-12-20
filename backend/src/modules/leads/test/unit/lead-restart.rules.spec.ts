import { describe, expect, it } from 'vitest';
import { restartOf } from '../../assignment/lead-restart.rules.js';

// Decided 20/12/2026 (owner): what a lead given out changes to
describe('restartOf', () => {
  it('a lead handed to another agent starts over, with no care result', () => {
    expect(
      restartOf(
        { careStatus: 'NOT_INTERESTED', interest: 'LIFE', stage: 'LOST' },
        true,
      ),
    ).toEqual({
      careStatus: null,
      interest: 'UNDETERMINED',
      stage: 'CONTACTED',
    });
    expect(
      restartOf(
        { careStatus: 'HIGH_POTENTIAL', interest: 'LIFE', stage: 'MET' },
        true,
      ),
    ).toEqual({ careStatus: null, interest: 'UNDETERMINED' });
    expect(
      restartOf({ careStatus: null, interest: null, stage: 'NEW' }, true),
    ).toEqual({ interest: 'UNDETERMINED' });
  });

  it('a won lead keeps everything', () => {
    expect(
      restartOf({ careStatus: 'WON', interest: 'LIFE', stage: 'ISSUED' }, true),
    ).toBeNull();
  });

  it('given for the first time, only "Chốt xịt" starts again', () => {
    expect(
      restartOf(
        { careStatus: 'DROPPED', interest: 'LIFE', stage: 'LOST' },
        false,
      ),
    ).toEqual({ careStatus: null, stage: 'CONTACTED' });
    expect(
      restartOf(
        { careStatus: 'LOW_POTENTIAL', interest: 'LIFE', stage: 'MET' },
        false,
      ),
    ).toBeNull();
  });
});
