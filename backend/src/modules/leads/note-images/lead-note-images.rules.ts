import { ErrorCode } from '../../../common/errors.js';

/** NOTE-8: how long the author of a note may change it, and put images on the first one. */
export const NOTE_EDIT_MS = 24 * 3_600_000;

/**
 * Images on lead notes (decided 17/12/2026, owner). The browser shrinks a photo before sending it;
 * the API still checks every limit here and re-encodes the image itself.
 */
export const NOTE_IMAGE_RULES = {
  /** Bytes of one upload, after the browser has shrunk it. */
  maxBytes: 5 * 1024 * 1024,
  /** Pixels of one upload: a small file can still open into gigabytes of memory. */
  maxPixels: 40_000_000,
  /** The longest side kept, and the longest side of the small image the list shows. */
  longEdge: 2048,
  thumbEdge: 320,
  perNote: 5,
  /** Decided 26/12/2026: one place for the whole customer, so more than a note takes. */
  perDescription: 10,
  perLead: 100,
  /** One person's uploads: a burst, and a rolling day. */
  burst: { count: 30, ms: 10 * 60_000 },
  daily: { count: 200, ms: 24 * 3_600_000 },
  /** A GA without a storage limit of its own keeps at most this much of note images. */
  defaultStorageMb: 5 * 1024,
  /** An upload nothing carries within a day is removed. */
  waitingMs: 24 * 3_600_000,
} as const;

/** The type of an image from its first bytes, never from its name: JPEG, PNG or WebP only. */
export function sniffImage(bytes: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  const at = (offset: number, values: number[]) => values.every((value, index) => bytes[offset + index] === value);
  if (bytes.length < 12) return null;
  if (at(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

export interface UploadState {
  /** The person's uploads in the burst window and in the last day, and the oldest of each. */
  recent: number;
  daily: number;
  recentSince?: Date | null;
  dailySince?: Date | null;
  /** Images already on the lead, waiting ones included. */
  onLead: number;
  /** Bytes of note images the GA keeps, and the GA's limit in MB (null: the default). */
  usedBytes: number;
  storageMb: number | null | undefined;
  adding: number;
}

/** Why one more upload is refused, or null when it may go ahead. */
export function uploadRefusal(state: UploadState): ErrorCode | null {
  if (state.recent >= NOTE_IMAGE_RULES.burst.count || state.daily >= NOTE_IMAGE_RULES.daily.count)
    return ErrorCode.UploadRateLimited;
  if (state.onLead >= NOTE_IMAGE_RULES.perLead) return ErrorCode.LeadImageLimit;
  const limitMb = state.storageMb ?? NOTE_IMAGE_RULES.defaultStorageMb;
  if (state.usedBytes + state.adding > limitMb * 1024 * 1024) return ErrorCode.PlanStorageLimit;
  return null;
}

/** How long until a person held back by `upload_rate_limited` may upload again, in whole seconds. */
export function retryAfterSeconds(state: Pick<UploadState, 'daily' | 'recentSince' | 'dailySince'>, now: number): number {
  const { burst, daily } = NOTE_IMAGE_RULES;
  const until =
    state.daily >= daily.count && state.dailySince
      ? state.dailySince.getTime() + daily.ms
      : state.recentSince
        ? state.recentSince.getTime() + burst.ms
        : now + 60_000;
  return Math.max(1, Math.ceil((until - now) / 1000));
}
