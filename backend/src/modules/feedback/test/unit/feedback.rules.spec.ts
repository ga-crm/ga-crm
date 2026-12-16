import { describe, expect, it } from 'vitest';
import { ErrorCode } from '../../../../common/errors.js';
import { FEEDBACK_RULES, imageView, PAGE_PATTERN, retryAfterSeconds, sendRefusal } from '../../inbox/feedback.rules.js';

describe('platform feedback rules (decided 17/12/2026)', () => {
  it('allows ten feedback a person in a rolling day, then refuses', () => {
    expect(sendRefusal({ count: FEEDBACK_RULES.daily.count - 1, oldest: null })).toBeNull();
    expect(sendRefusal({ count: FEEDBACK_RULES.daily.count, oldest: new Date() })).toBe(ErrorCode.FeedbackRateLimited);
  });

  it('says when the oldest feedback of the day leaves the window', () => {
    const now = Date.UTC(2026, 11, 17, 12);
    const oldest = new Date(now - FEEDBACK_RULES.daily.ms + 90_000);
    expect(retryAfterSeconds({ count: 10, oldest }, now)).toBe(90);
    expect(retryAfterSeconds({ count: 10, oldest: new Date(now - FEEDBACK_RULES.daily.ms - 5) }, now)).toBe(1);
  });

  it('takes a path of the app as the page, never an address elsewhere', () => {
    expect(PAGE_PATTERN.test('/leads/019b')).toBe(true);
    expect(PAGE_PATTERN.test('/')).toBe(true);
    expect(PAGE_PATTERN.test('//evil.example')).toBe(false);
    expect(PAGE_PATTERN.test('https://evil.example')).toBe(false);
    expect(PAGE_PATTERN.test('/a b')).toBe(false);
  });

  it('never shows storage keys of the screenshots', () => {
    expect(imageView([{ id: 'a', key: 't/x/feedback/1/a', thumbKey: 't/x/feedback/1/a-thumb', width: 10, height: 20, size: 3 }])).toEqual([
      { id: 'a', width: 10, height: 20 },
    ]);
  });
});
