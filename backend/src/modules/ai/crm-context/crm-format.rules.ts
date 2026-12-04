import type { Pseudonymizer } from '../privacy/pseudonymizer.rules.js';
import { stripHealth } from '../privacy/pseudonymizer.rules.js';

/**
 * How CRM data is written for the model (AI-19): dates in Vietnam time, ages instead of birth
 * dates, people as tokens, health sentences removed, empty fields left out. Pure.
 */

/** Age in whole years in Vietnam time (AI-19: an age, never the birth date). */
export function ageOf(dob: string | null, today: string): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const [year, month, day] = dob.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return ty - year - (tm < month || (tm === month && td < day) ? 1 : 0);
}

export const vietnamToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    now,
  );

/** A date or instant as YYYY-MM-DD (HH:mm) in Vietnam time, which the model reads easily. */
export function when(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return value;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
}

/** Empty fields left out, so the model reads only what is known. */
export const compact = (value: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) =>
        item !== null &&
        item !== undefined &&
        item !== '' &&
        !(Array.isArray(item) && item.length === 0),
    ),
  );

/** AI-24: what the model reads for a token it may not or cannot open. */
export const notFoundText = (token: string) =>
  `Không tìm thấy ${token}. Người dùng không xem được bản ghi này, hoặc token không thuộc cuộc trò chuyện.`;

/** Free text (notes, comments) without health sentences, people as tokens. */
export function freeText(
  names: Pseudonymizer,
  text: string | null | undefined,
): string | null {
  return text ? names.scrub(stripHealth(text)) : null;
}

/** An agent or colleague as an `A` token, keyed by their agent code. */
export function agentToken(
  names: Pseudonymizer,
  code: string | null,
  name: string | null | undefined,
): string | null {
  return code ? names.tokenFor('A', `agent:${code}`, name ?? code) : null;
}

/** The record behind a token of this conversation, or null for a token of another type. */
export function idOf(
  names: Pseudonymizer,
  token: string,
  type: 'L' | 'K',
): string | null {
  const key = token.replace(/[[\]\s]/g, '').toUpperCase();
  const entry = names.map[key];
  return entry && entry.type === type ? entry.ref : null;
}
