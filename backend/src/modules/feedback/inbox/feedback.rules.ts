import { ErrorCode } from '../../../common/errors.js';

/**
 * Feedback on the platform (decided 17/12/2026, owner): anyone in a GA writes what is wrong or
 * could be better, with up to three screenshots; the GA director reads it, the sender named.
 */
export const FEEDBACK_KINDS = ['BUG', 'IDEA', 'HARD_TO_USE', 'OTHER'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_RULES = {
  bodyMax: 2000,
  /** The screen the person had open, as a path of the app. */
  pageMax: 200,
  images: 3,
  /** Bytes of one screenshot, after the browser has shrunk it. */
  imageBytes: 5 * 1024 * 1024,
  /** One person's feedback in a rolling day. */
  daily: { count: 10, ms: 24 * 3_600_000 },
} as const;

/** A path of the app, never an address elsewhere: `/leads/…`, no scheme, no host, no spaces. */
export const PAGE_PATTERN = /^\/(?!\/)\S*$/;

export interface SentState {
  count: number;
  /** The oldest of the person's feedback still inside the day. */
  oldest: Date | null;
}

/** The refusal of one more feedback today, if any. */
export const sendRefusal = (state: SentState): ErrorCode | null =>
  state.count >= FEEDBACK_RULES.daily.count ? ErrorCode.FeedbackRateLimited : null;

/** Seconds until the oldest feedback of the day leaves the window, so one more is allowed. */
export function retryAfterSeconds(state: SentState, now: number): number {
  if (!state.oldest) return 60;
  const left = state.oldest.getTime() + FEEDBACK_RULES.daily.ms - now;
  return Math.max(1, Math.ceil(left / 1000));
}

/** One screenshot of a feedback as stored in its `images` list. */
export interface FeedbackImage {
  id: string;
  key: string;
  thumbKey: string;
  width: number;
  height: number;
  size: number;
}

/** The screenshots as the director's list shows them: no storage keys. */
export const imageView = (images: FeedbackImage[]) =>
  images.map(({ id, width, height }) => ({ id, width, height }));
