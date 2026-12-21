/** Section 18.9 and 19.3-19.5: the lists a Success file must match (IMP-7). */

/** CUS-2 */
export const CLIENT_TIERS = ['Thân thiết', 'Bạc', 'Vàng', 'Kim Cương'] as const;
/** CUS-2. Decided 07/12/2026: the insurer's client list also writes Ly thân and Góa. */
export const MARITAL_STATUSES = [
  'Độc thân',
  'Đã kết hôn',
  'Ly thân',
  'Ly hôn',
  'Góa',
] as const;
/** MAN-2 */
export const GENDERS = ['Nam', 'Nữ'] as const;

/**
 * PDP-3 + CUS-3, changed 03/12/2026: a client's contact data. Only the agent who looks after the
 * client sees it; a file fills a field only while it is empty, so what the GA typed stays.
 */
export const CLIENT_CONTACT_FIELDS = [
  'phone',
  'email',
  'homePhone',
  'address',
] as const;
export type ClientContactField = (typeof CLIENT_CONTACT_FIELDS)[number];
/**
 * Decided 06/12/2026 (owner): the care note ("Thông tin chăm sóc") is private like the contact data:
 * only the agent who looks after the client reads it, on screen, in files, in the history and
 * through the AI assistant. Unlike contact data, a newer file still replaces it (CUS-3).
 */
export const CLIENT_PRIVATE_FIELDS = [
  ...CLIENT_CONTACT_FIELDS,
  'careInfo',
] as const;
export type ClientPrivateField = (typeof CLIENT_PRIVATE_FIELDS)[number];
/**
 * Decided 21/12/2026 (owner): the status a lead turned into a client gives its policy. The agent
 * picks one: the contract is issued and in force, or the application is still waiting to be issued.
 * A word typed by hand ("Đã phát hành", "Đang thẩm định") matched no Success status.
 */
export const POLICY_IN_FORCE = 'Đang hiệu lực';
export const POLICY_AWAITING_ISSUE = 'Chờ phát hành';
export const CONVERT_POLICY_STATUSES = [
  POLICY_IN_FORCE,
  POLICY_AWAITING_ISSUE,
] as const;
export type ConvertPolicyStatus = (typeof CONVERT_POLICY_STATUSES)[number];
/** CUS-10 */
export const PREMIUM_FREQUENCIES = ['Năm', 'Nửa năm', 'Quý', 'Tháng'] as const;
/**
 * Personal data kept on a policy (decided 25/11/2026): the change history records that it
 * changed, never its value, and the API returns it only through an audited reveal. Since
 * 03/12/2026 the same holds for a client's contact data a file brings (PDP-9).
 */
export const HIDDEN_FIELDS: ReadonlySet<string> = new Set([
  'contactAddress',
  'phone',
  'email',
  'homePhone',
  'address',
  // Decided 06/12/2026: the care note too
  'careInfo',
]);
/**
 * Decided 26/11/2026: what a GA records about caring for a client. A claim says when and where,
 * never why (PDP-1); a seminar or health check is one the client attended; a gift or visit is care
 * after the sale; cash and gifts on signing are kept apart.
 */
export const CARE_RECORD_KINDS = [
  'CLAIM',
  'SEMINAR',
  'HEALTH_CHECK',
  'GIFT',
  'VISIT',
  'SIGNING_CASH',
  'SIGNING_GIFT',
] as const;
export type CareRecordKind = (typeof CARE_RECORD_KINDS)[number];
/** How a referred person relates to the client who referred them. */
export const REFERRAL_RELATIONS = [
  'FAMILY',
  'FRIEND',
  'COLLEAGUE',
  'NEIGHBOR',
  'OTHER',
] as const;
export type ReferralRelation = (typeof REFERRAL_RELATIONS)[number];
export const REFERRAL_RESULTS = ['PENDING', 'SUCCESS', 'FAILED'] as const;
export type ReferralResult = (typeof REFERRAL_RESULTS)[number];
/** The roles a person holds on a policy (CUS-11): owner, life insured, beneficiary. */
export const POLICY_ROLES = ['PO', 'LI', 'BEN'] as const;
export type PolicyRole = (typeof POLICY_ROLES)[number];
/** CUS-13 */
export const APPLICATION_STATUSES = [
  'Đã phát hành hợp đồng',
  'Đã hủy Hồ sơ YCBH',
  'Đang chờ phát hành hợp đồng',
  'Đang chờ NB hủy hồ sơ YCBH',
  'Đang chờ NB xử lý',
  'Đang chờ Thư thỏa thuận/Bổ sung thông tin',
] as const;

/** CUS-4 */
export const LINK_SOURCES = [
  'POLICY_HOLDER',
  'POLICY_INSURED',
  'APPLICATION',
  'CLIENTS_SHEET',
  'CLIENTS_SHEET_SCOPE',
  'MANUAL',
  'LEAD_LINK',
] as const;
export type LinkSource = (typeof LINK_SOURCES)[number];
/** CUS-4: the one source that shows a client without making it the agent's own. */
export const SEE_ONLY_SOURCES: readonly LinkSource[] = ['CLIENTS_SHEET_SCOPE'];
/** Links worked out from policies, applications and linked leads, as opposed to stored ones. */
export const DERIVED_SOURCES: readonly LinkSource[] = [
  'POLICY_HOLDER',
  'POLICY_INSURED',
  'APPLICATION',
  'LEAD_LINK',
];

/** IMP-6 */
export const CLIENT_CODE = /^\d{10}$/;
export const POLICY_NO = /^\d{9}$/;
export const APPLICATION_KEY = /^[A-Za-z0-9]{4,20}$/;

/** IMP-31 + section 18.9 (SuccessActivityType), in the order of `activity_type_id` 1-7. */
export const SUCCESS_ACTIVITY_TYPES = [
  'CHECKIN',
  'CALL',
  'SOCIAL_POST',
  'MEETING',
  'COACHING',
  'OTHER',
  'PROPOSAL',
] as const;
export type SuccessActivityType = (typeof SUCCESS_ACTIVITY_TYPES)[number];

/** IMP-31 */
export const SUCCESS_ACTIVITY_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'returned',
  'rejected',
  'locked',
] as const;
