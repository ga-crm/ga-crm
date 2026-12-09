import { ApiException } from '../../../../common/errors.js';
import { mayHeadTree } from '../../editing/agent-editing.rules.js';
import { assertDatesInOrder } from '../../editing/agent-editing.service.js';

describe('assertDatesInOrder', () => {
  it('an agent cannot stop before they start, as the agent form checks it', () => {
    const refused = () => assertDatesInOrder('2024-02-01', '2024-01-31');
    expect(refused).toThrow(ApiException);
    try {
      refused();
    } catch (error) {
      expect((error as ApiException).getStatus()).toBe(400);
      expect((error as ApiException).getResponse()).toEqual({
        error: 'end_before_start',
      });
    }
  });

  it('the same day, a later day or a missing date is fine', () => {
    expect(() => assertDatesInOrder('2024-02-01', '2024-02-01')).not.toThrow();
    expect(() => assertDatesInOrder('2024-02-01', '2025-01-01')).not.toThrow();
    expect(() => assertDatesInOrder('2024-02-01', null)).not.toThrow();
    expect(() => assertDatesInOrder(null, '2020-01-01')).not.toThrow();
    expect(() => assertDatesInOrder(undefined, undefined)).not.toThrow();
  });
});

describe('mayHeadTree (decided 09/12/2026)', () => {
  it('only the GA director heads the tree', () => {
    expect(mayHeadTree('1', '1', false)).toBe(true);
    expect(mayHeadTree('2', '1', false)).toBe(false);
    expect(mayHeadTree('2', '1', true)).toBe(false);
  });

  it('without the director on the tree, only the first agent starts it', () => {
    expect(mayHeadTree('2', null, true)).toBe(true);
    expect(mayHeadTree('2', null, false)).toBe(false);
  });
});
