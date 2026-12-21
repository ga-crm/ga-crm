import { normalizeName } from '../../../common/normalize.js';
import type { Actor } from '../../../common/rbac.js';

/** Section 18.9 */
export const LEAD_STAGES = [
  'NEW',
  'CONTACTED',
  'APPOINTMENT',
  'MET',
  'PROPOSAL',
  'SUBMITTED',
  'ISSUED',
  'LOST',
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

/** OPT-2: the system interest codes. A GA adds its own in the catalogue (OPT-3). */
export const LEAD_INTERESTS = [
  'NOT_REACHED',
  'UNDETERMINED',
  'NOT_INTERESTED',
  'LIFE',
  'HEALTH_CARD',
] as const;
export type SystemInterest = (typeof LEAD_INTERESTS)[number];
/** A code from the GA's catalogue: a system code or one the GA added. */
export type LeadInterest = string;

/**
 * OPT-2 + OPT-7: only these care codes drive the stage. Decided 20/12/2026 (owner): "Đang chăm sóc"
 * (CARING) gives way to two levels, "Tiềm năng cao" and "Tiềm năng thấp"; CARING stays a hidden code
 * so old history still reads, and its leads moved to LOW_POTENTIAL.
 */
export const LEAD_CARE_STATUSES = [
  'NOT_INTERESTED',
  'LOW_POTENTIAL',
  'HIGH_POTENTIAL',
  'WON',
  'DROPPED',
  'CARING',
] as const;
export type SystemCareStatus = (typeof LEAD_CARE_STATUSES)[number];

/**
 * Decided 20/12/2026 (owner): the care results that mean the agent is still caring for the lead, at a
 * high or low chance of a sale (CARING, the old single value, too). Each is counted on its own.
 */
export const ONGOING_CARE = [
  'HIGH_POTENTIAL',
  'LOW_POTENTIAL',
  'CARING',
] as const;
export const isOngoingCare = (value: string | null | undefined): boolean =>
  !!value && (ONGOING_CARE as readonly string[]).includes(value);
export type LeadCareStatus = string;

export const isSystemCare = (
  value: string | null | undefined,
): value is SystemCareStatus =>
  !!value && (LEAD_CARE_STATUSES as readonly string[]).includes(value);

export const LEAD_ORIGINS = [
  'GA',
  'IMPORT',
  'FC_OWN',
  'PUBLIC_FORM',
  'REFERRAL',
] as const;
export type LeadOrigin = (typeof LEAD_ORIGINS)[number];

const HOUR_MS = 60 * 60 * 1000;
/** LEAD-29: the default; each GA sets its own in its settings (section 5.2). */
export const CONTACT_DEADLINE_MS = 48 * HOUR_MS;
export const deadlineMs = (hours: number): number => hours * HOUR_MS;
/** LEAD-22: the automatic task names the GA's own deadline. */
export const contactTaskTitle = (hours: number): string =>
  `Liên hệ khách hàng trong ${hours} giờ`;
export const NEXT_ACTION_TASK_TITLE = 'Liên hệ tiếp theo lịch hẹn';

/** LEAD-5: the day a lead arrives, on the GA's calendar (Vietnam time). */
export const today = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    now,
  );

/**
 * LEAD-17. OPT-7: a care status the GA added is only a label, so it neither closes the lead nor
 * moves it on; only the four system codes count here.
 */
export function stageFor(
  care: LeadCareStatus | null | undefined,
  interest: LeadInterest | null | undefined,
  current: LeadStage,
): LeadStage {
  const systemCare = isSystemCare(care) ? care : null;
  if (systemCare === 'WON')
    return current === 'ISSUED' ? 'ISSUED' : 'SUBMITTED';
  if (systemCare === 'DROPPED' || systemCare === 'NOT_INTERESTED')
    return 'LOST';
  if ((current === 'NEW' || current === 'LOST') && (systemCare || interest)) {
    return 'CONTACTED';
  }
  return current;
}

/**
 * PDP-3, tightened 29/11/2026 (project owner): a phone someone may not see shows no digit at all,
 * not even the first or last ones, and not its length. Used for every API answer and audit entry.
 */
export const PHONE_HIDDEN = '**********';
export const maskPhone = (_phone: string): string => PHONE_HIDDEN;

/**
 * PDP-3: history fields that hold a customer's contact data, masked for whoever does not look
 * after the lead. A merge row keeps the merged lead's number. Decided 04/12/2026: email and street
 * address too, so nobody reads another seller's customer through the history.
 */
export const CONTACT_HISTORY_FIELDS: readonly string[] = [
  'phone',
  'merge',
  'email',
  'addressLine',
];

/**
 * IMP-32: the key that matches one customer between the CRM and Success, in the only shape Success
 * files carry phones (`0912***678`). It compares records inside the server and is never shown.
 */
export const phoneMatchKey = (phone: string): string =>
  `${phone.slice(0, 4)}***${phone.slice(-3)}`;

/** CMT-3: someone else commented since the assignee last opened the lead. */
export function hasNewComment(
  actor: Pick<Actor, 'id' | 'agentCode'>,
  lead: {
    assignedAgentCode: string | null;
    lastCommentAt: Date | null;
    lastCommentBy: string | null;
    assigneeViewedAt: Date | null;
  },
): boolean {
  return (
    !!actor.agentCode &&
    lead.assignedAgentCode === actor.agentCode &&
    !!lead.lastCommentAt &&
    lead.lastCommentBy !== actor.id &&
    (!lead.assigneeViewedAt || lead.lastCommentAt > lead.assigneeViewedAt)
  );
}

/**
 * Decided 20/12/2026 (owner): a lead past "Mới" was contacted, so it must have a contact logged ("Liên
 * hệ gần nhất"). One its agent holds that has none is flagged for the agent until they log one. A
 * lost lead is out of the question.
 */
export const UNLOGGED_STAGES = ['NEW', 'LOST'] as const;
export function isUnlogged(lead: {
  assignedAgentCode?: string | null;
  lastContactAt?: Date | null;
  stage: string;
}): boolean {
  return (
    !!lead.assignedAgentCode &&
    !lead.lastContactAt &&
    !(UNLOGGED_STAGES as readonly string[]).includes(lead.stage)
  );
}

/**
 * Decided 20/12/2026 (owner): moving a lead to a stage past "Mới" (other than "Thất bại") by hand
 * needs a contact logged first ("Ghi nhận chăm sóc"); the files and Success move it on their own.
 */
export const needsContactFirst = (
  lead: { lastContactAt?: Date | null },
  from: string,
  to: string,
): boolean =>
  to !== from &&
  !lead.lastContactAt &&
  !(UNLOGGED_STAGES as readonly string[]).includes(to);

/** LEAD-29 */
export function isOverdue(
  lead: {
    assignedAgentCode?: string | null;
    assignedAt?: Date | null;
    firstContactAt?: Date | null;
    interest?: string | null;
    careStatus?: string | null;
  },
  now: number,
  deadline = CONTACT_DEADLINE_MS,
): boolean {
  return (
    !!lead.assignedAgentCode &&
    !!lead.assignedAt &&
    now - lead.assignedAt.getTime() > deadline &&
    !lead.firstContactAt &&
    !lead.interest &&
    !lead.careStatus
  );
}

/** Decided 22/12/2026 (owner): the care result whose cadence a lead with none yet goes by. */
export const CARE_DUE_FALLBACK = 'CARING';

/**
 * Decided 22/12/2026 (owner): a held lead not lost is due for care once its last logged care (or its
 * assignment, before any) is older than the cadence of its care result (`cadences`, in days).
 */
export function isCareDue(
  lead: {
    assignedAgentCode?: string | null;
    assignedAt?: Date | null;
    lastContactAt?: Date | null;
    careStatus?: string | null;
    stage: string;
  },
  cadences: ReadonlyMap<string, number>,
  now: number,
): boolean {
  const days = cadences.get(lead.careStatus ?? CARE_DUE_FALLBACK);
  const since = Math.max(
    lead.lastContactAt?.getTime() ?? 0,
    lead.assignedAt?.getTime() ?? 0,
  );
  return (
    !!days &&
    !!lead.assignedAgentCode &&
    lead.stage !== 'LOST' &&
    since > 0 &&
    now - since > days * 86_400_000
  );
}

export const APPLICATION_NO = /^[A-Za-z0-9]{4,20}$/; // LEAD-11
export const POLICY_NO = /^\d{9}$/; // LEAD-11

const INTEREST_WORDS: Record<SystemInterest, readonly string[]> = {
  NOT_REACHED: ['Chưa nghe máy', 'Không nghe máy', 'Knm'],
  UNDETERMINED: ['Chưa xác định'],
  NOT_INTERESTED: [
    'Không quan tâm',
    'Không có nhu cầu',
    'Không còn nhu cầu',
    'Kcnc',
  ],
  LIFE: ['Quan tâm nhân thọ', 'Nhân thọ', 'Quan tâm nhân thọ net'],
  HEALTH_CARD: [
    'Quan tâm thẻ rời',
    'Thẻ rời',
    'Thẻ rời nội trú',
    'Thẻ rời nội+ngoại',
    'Rời nội trú',
    'Rời nội ngoại trú',
  ],
};

const CARE_WORDS: Record<SystemCareStatus, readonly string[]> = {
  // Decided 20/12/2026 (owner): a file's plain "Đang chăm sóc" reads as the low level
  HIGH_POTENTIAL: ['Đang chăm sóc - Tiềm năng cao', 'Tiềm năng cao'],
  LOW_POTENTIAL: [
    'Đang chăm sóc - Tiềm năng thấp',
    'Tiềm năng thấp',
    'Đang chăm sóc',
    'Chăm sóc thêm',
    'Hẹn gọi lại',
    'Quan tâm',
  ],
  CARING: [],
  WON: ['Đã chốt'],
  DROPPED: ['Chốt xịt', 'Dừng chăm sóc', 'Đã mua bên khác'],
  NOT_INTERESTED: ['Không quan tâm', 'Không còn nhu cầu', 'Kcnc'],
};

function fromWords<T extends string>(
  value: string,
  words: Record<T, readonly string[]>,
): T | null {
  // "Đang chăm sóc-Tiềm năng cao" and "Đang chăm sóc - Tiềm năng cao" are the same words
  const norm = (text: string) =>
    normalizeName(text.replace(/_/g, ' ').replace(/\s*-\s*/g, ' - '));
  const wanted = norm(value);
  for (const code of Object.keys(words) as T[]) {
    if (
      norm(code) === wanted ||
      words[code].some((word) => norm(word) === wanted)
    ) {
      return code;
    }
  }
  return null;
}

/**
 * IMP-25 + OPT-10: how a GA writes its values in a file. `labels` maps the normalised label of each
 * shown catalogue value to its code; `hidden` holds the codes the GA has hidden (OPT-8).
 */
export interface ImportLabels {
  labels: ReadonlyMap<string, string>;
  hidden: ReadonlySet<string>;
}

/** The GA's own label first, then the system synonyms; a hidden value is not accepted. */
function fromCatalogue<T extends string>(
  value: string,
  words: Record<T, readonly string[]>,
  catalogue?: ImportLabels,
): string | null {
  const own = catalogue?.labels.get(normalizeName(value));
  if (own) return own;
  const code = fromWords(value, words);
  return code && !catalogue?.hidden.has(code) ? code : null;
}

/** LEAD-10 and LEAD-12: both kinds of interest in one cell count as life insurance. */
export function parseInterest(
  value: string,
  catalogue?: ImportLabels,
): LeadInterest | null {
  const normalized = normalizeName(value);
  if (
    normalized.includes('NHAN THO') &&
    normalized.includes('THE ROI') &&
    !catalogue?.hidden.has('LIFE')
  ) {
    return 'LIFE';
  }
  return fromCatalogue(value, INTEREST_WORDS, catalogue);
}

/** LEAD-11 */
export const parseCareStatus = (
  value: string,
  catalogue?: ImportLabels,
): LeadCareStatus | null => fromCatalogue(value, CARE_WORDS, catalogue);

/** LEAD-32: linking opens at PROPOSAL, or once the lead is won. */
export const canLinkLead = (lead: {
  stage: string;
  careStatus?: string | null;
}): boolean =>
  ['PROPOSAL', 'SUBMITTED', 'ISSUED'].includes(lead.stage) ||
  lead.careStatus === 'WON';
