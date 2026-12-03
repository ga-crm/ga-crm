import { describe, expect, it } from 'vitest';
import { plannedOf, snapshotOf } from '../../commit/plan-snapshot.util.js';
import type { Planned } from '../../planning/import-plan.types.js';

/** G7 stage 3: a retried batched write takes back the plan of its first attempt, unchanged. */
describe('Plan snapshot of a batched write', () => {
  it('Open question I: Dates, Maps and Sets come back as they were, so a retry writes what was confirmed', () => {
    const planned = {
      results: new Map([
        ['02_Clients', { counts: { inserted: 2, updated: 1 }, issues: [] }],
      ]),
      success: {
        clients: [
          {
            clientCode: '0012345',
            isNew: true,
            set: { name: 'Khách', dob: new Date('1990-05-01T00:00:00.000Z'), note: undefined },
          },
        ],
        seen: new Set(['00100004']),
        // Strings that look like dates stay strings
        effectiveDate: '2024-06-01',
        at: '2026-12-03T00:00:00.000Z',
      },
    } as unknown as Planned;

    const back = plannedOf(snapshotOf(planned)) as unknown as typeof planned & {
      success: { clients: { set: { dob: Date } }[]; seen: Set<string>; effectiveDate: string; at: string };
    };

    expect(back.results).toBeInstanceOf(Map);
    expect(back.results.get('02_Clients')).toEqual(planned.results.get('02_Clients'));
    expect(back.success.clients[0].set.dob).toBeInstanceOf(Date);
    expect(back.success.clients[0].set.dob.toISOString()).toBe('1990-05-01T00:00:00.000Z');
    expect(back.success.clients[0].set).not.toHaveProperty('note');
    expect(back.success.seen).toEqual(new Set(['00100004']));
    expect(back.success.effectiveDate).toBe('2024-06-01');
    expect(back.success.at).toBe('2026-12-03T00:00:00.000Z');
    // Leading zeros of natural keys survive (CLAUDE.md rule 6)
    expect(back.success.clients[0].clientCode).toBe('0012345');
  });
});
