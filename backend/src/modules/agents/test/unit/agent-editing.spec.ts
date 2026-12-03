import { ApiException } from '../../../../common/errors.js';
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
