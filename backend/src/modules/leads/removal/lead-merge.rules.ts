import type { Lead } from '../shared/lead.entities.js';

const earliest = (a: Date | null, b: Date | null) =>
  a && b ? (a < b ? a : b) : (a ?? b);
const latest = (a: Date | null, b: Date | null) =>
  a && b ? (a > b ? a : b) : (a ?? b);

/**
 * LEAD-41: what the kept lead takes from the merged one. It fills its blanks from the other, keeps
 * the earliest first contact and the latest contact and comment, and takes the other's client link
 * when it has none.
 */
export function keptLeadValues(keep: Lead, gone: Lead, now: Date) {
  const fill = Object.fromEntries(
    (
      [
        'email',
        'dob',
        'age',
        'province',
        'extraInfo',
        'description',
        'productInterest',
        'productSecondary',
      ] as const
    )
      .filter((field) => keep[field] === null && gone[field] !== null)
      .map((field) => [field, gone[field]]),
  );
  // Decided 26/11/2026: the place moves as a whole, so a commune stays in its province
  if (keep.provinceCode === null && gone.provinceCode !== null)
    Object.assign(fill, {
      provinceCode: gone.provinceCode,
      wardCode: gone.wardCode,
      ...(keep.addressLine === null && { addressLine: gone.addressLine }),
    });
  const lastComment = latest(keep.lastCommentAt, gone.lastCommentAt);
  return {
    ...fill,
    firstContactAt: earliest(keep.firstContactAt, gone.firstContactAt),
    lastContactAt: latest(keep.lastContactAt, gone.lastContactAt),
    ...(lastComment && {
      lastCommentAt: lastComment,
      lastCommentBy:
        lastComment === gone.lastCommentAt
          ? gone.lastCommentBy
          : keep.lastCommentBy,
    }),
    ...(!keep.clientId &&
      gone.clientId && {
        clientId: gone.clientId,
        linkStatus: gone.linkStatus,
        linkedBy: gone.linkedBy,
        linkedAt: gone.linkedAt,
      }),
    updatedAt: now,
  };
}
