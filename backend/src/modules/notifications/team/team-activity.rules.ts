import type { NotificationType } from '../shared/notification.rules.js';

/**
 * Decided 09/12/2026 (owner): what an agent does that their direct manager on the agent tree, the GA
 * director and Admin hear about. `stage` is the stage a lead was moved to.
 */
export type TeamActivity =
  | { kind: 'CONTACT' | 'LEAD_NEW' | 'LEAD_DROPPED' | 'CLIENT_NEW' | 'POLICY_NEW' }
  | { kind: 'LEAD_STAGE'; stage: string };

/** NTF-3: the manager turns each of the three groups on or off. */
const TYPE_OF: Record<TeamActivity['kind'], NotificationType> = {
  CONTACT: 'TEAM_CONTACT',
  LEAD_NEW: 'TEAM_LEAD',
  LEAD_STAGE: 'TEAM_LEAD',
  LEAD_DROPPED: 'TEAM_LEAD',
  CLIENT_NEW: 'TEAM_CLIENT',
  POLICY_NEW: 'TEAM_CLIENT',
};

const vietnamDay = (at: Date): string =>
  new Date(at.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

/**
 * Where the notice leads: a report with a row of figures per agent, because a line manager does not
 * open the customers of their line (decided 27/11/2026). Not the list behind R2's numbers (`cell`),
 * which names customers.
 */
function linkOf(kind: TeamActivity['kind'], day: string) {
  const report = (query: Record<string, string>) =>
    `/reports?${new URLSearchParams(query).toString()}`;
  switch (kind) {
    case 'CONTACT':
      return report({ report: 'activities', from: day, to: day });
    case 'LEAD_NEW':
      return report({ from: day, to: day });
    case 'LEAD_STAGE':
    case 'LEAD_DROPPED':
      return report({ report: 'pipeline' });
    default:
      return report({ report: 'care' });
  }
}

/**
 * NTF-4: who did it, what kind and how many, never the customer. Notices with the same data but
 * `count` add up while unread; `day` keeps each Vietnam day apart.
 */
export function teamNotice(
  activity: TeamActivity,
  userId: string,
  at: Date,
) {
  const day = vietnamDay(at);
  return {
    type: TYPE_OF[activity.kind],
    data: { ...activity, userId, day, count: 1 },
    link: linkOf(activity.kind, day),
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
