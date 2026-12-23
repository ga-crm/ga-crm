import type { NotificationType } from '../shared/notification.rules.js';

/**
 * Decided 09/12/2026 (owner): what an agent does that the managers above them on the agent tree (UM,
 * BM) hear about; the GA director and Admin no longer do (decided 23/12/2026,
 * `shared/notice-roles.rules.ts`). `stage` is the stage a lead was moved to.
 */
export type TeamActivity =
  | {
      kind:
        | 'CONTACT'
        | 'LEAD_NEW'
        | 'LEAD_DROPPED'
        | 'CLIENT_NEW'
        | 'POLICY_NEW'
        // Decided 22/12/2026 (owner): a contact recorded on a client, as one on a lead is told
        | 'CLIENT_CONTACT';
    }
  | { kind: 'LEAD_STAGE'; stage: string };

/** NTF-3: the manager turns each of the three groups on or off. */
const TYPE_OF: Record<TeamActivity['kind'], NotificationType> = {
  CONTACT: 'TEAM_CONTACT',
  LEAD_NEW: 'TEAM_LEAD',
  LEAD_STAGE: 'TEAM_LEAD',
  LEAD_DROPPED: 'TEAM_LEAD',
  CLIENT_NEW: 'TEAM_CLIENT',
  POLICY_NEW: 'TEAM_CLIENT',
  CLIENT_CONTACT: 'TEAM_CLIENT',
};

const vietnamDay = (at: Date): string =>
  new Date(at.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/**
 * Decided 16/12/2026 (owner): the notice opens the list of the very leads or clients it is about,
 * since a line manager now works the leads and reads the clients of their line (decided 15/12/2026,
 * in place of the report of figures decided 27/11/2026). The inbox adds the notice to the link
 * (`notice=`), which the list reads the records from; the list still shows only what the reader
 * may see.
 */
export const teamLink = (kind: TeamActivity['kind']): string =>
  TYPE_OF[kind] === 'TEAM_CLIENT'
    ? '/clients?scope=all'
    : '/leads?tab=all';

/**
 * Who did it, what kind and how many, and which lead or client (`ids`; for a policy, its holder).
 * NTF-4: names are read in the app, never stored. Notices with the same data but `count` and `ids`
 * add up while unread; `day` keeps each Vietnam day apart.
 */
export function teamNotice(
  activity: TeamActivity,
  userId: string,
  recordId: string,
  at: Date,
) {
  const day = vietnamDay(at);
  return {
    type: TYPE_OF[activity.kind],
    data: { ...activity, userId, day, count: 1, ids: [recordId] },
    link: teamLink(activity.kind),
    adds: true,
  };
}

/**
 * Decided 15/12/2026 (owner): one notice per comment, naming the lead or client and the agent who
 * wrote it (`authorId`, named when the list is read, NTF-4), opening the comments.
 */
export function commentNotice(
  on: { leadId: string } | { clientId: string },
  authorId: string,
) {
  return {
    type: 'TEAM_COMMENT' as const,
    data: { ...on, authorId },
    link:
      'leadId' in on
        ? `/leads/${on.leadId}?tab=comments`
        : `/clients/${on.clientId}?tab=comments`,
  };
}
