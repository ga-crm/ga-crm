import { normalizeName } from '../../../common/normalize.js';
import { LEAD_STAGES } from '../../leads/leads.api.js';
import type { LeadStage } from '../../leads/leads.api.js';
import { POLICY_AWAITING_ISSUE } from '../shared/client.constants.js';

export { canLinkLead } from '../../leads/leads.api.js';

export type LinkReason = 'NAME' | 'PHONE' | 'GENDER' | 'AGE' | 'APPLICATION';

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Whole years between a `YYYY-MM-DD` birth date and today. */
const ageOn = (dob: string, today: string): number => {
  const years = Number(today.slice(0, 4)) - Number(dob.slice(0, 4));
  return today.slice(5) < dob.slice(5) ? years - 1 : years;
};

/**
 * LEAD-32: how likely a client is the person a lead became. Same name 0.6, same phone 0.4, same
 * gender 0.1, at most 3 years apart in age 0.1, an application made within 60 days
 * after the lead 0.2; at most 1.
 */
export function linkScore(
  lead: {
    nameNorm: string;
    phone: string;
    gender?: string | null;
    dob?: string | null;
    age?: number | null;
    leadDate: string;
  },
  client: {
    nameNorm: string;
    phone?: string | null;
    gender?: string | null;
    dob?: string | null;
  },
  applications: readonly { createdDate: string }[],
  today: string,
): { score: number; reasons: LinkReason[] } {
  const reasons: LinkReason[] = [];
  let score = 0;
  if (lead.nameNorm === client.nameNorm) {
    score += 0.6;
    reasons.push('NAME');
  }
  if (client.phone && client.phone === lead.phone) {
    score += 0.4;
    reasons.push('PHONE');
  }
  if (
    lead.gender &&
    client.gender &&
    normalizeName(lead.gender) === normalizeName(client.gender)
  ) {
    score += 0.1;
    reasons.push('GENDER');
  }
  const leadAge = lead.dob ? ageOn(lead.dob, today) : (lead.age ?? null);
  const clientAge = client.dob ? ageOn(client.dob, today) : null;
  // Decided 27/11/2026: no age band any more, so only a client's date of birth gives their age
  const sameAge =
    leadAge !== null &&
    clientAge !== null &&
    Math.abs(leadAge - clientAge) <= 3;
  if (sameAge) {
    score += 0.1;
    reasons.push('AGE');
  }
  const until = addDays(lead.leadDate, 60);
  if (
    applications.some(
      (item) => item.createdDate >= lead.leadDate && item.createdDate <= until,
    )
  ) {
    score += 0.2;
    reasons.push('APPLICATION');
  }
  return { score: Math.min(1, Math.round(score * 100) / 100), reasons };
}

/** CUS-13 */
const ISSUED_APPLICATION = 'Đã phát hành hợp đồng';

/** Decided 21/12/2026 (owner): the status a lead won gives a policy not issued yet. */
export const awaitsIssue = (status?: string | null): boolean =>
  !!status && normalizeName(status) === normalizeName(POLICY_AWAITING_ISSUE);

/**
 * LEAD-33: the stage Success data puts a linked lead at, or null when it would not move. The
 * application the agent named counts; without one, those made since the lead. An issued
 * application, or a policy the client holds that started since the lead, means ISSUED. A lead never
 * moves back, and a lost lead is left alone.
 */
export function stageFromSuccess(
  lead: {
    stage: LeadStage;
    leadDate: string;
    applicationNo?: string | null;
    policyNo?: string | null;
  },
  data: {
    applications: readonly {
      applicationNo: string;
      status: string;
      createdDate: string;
      issuedDate?: string | null;
      policyNo?: string | null;
    }[];
    /** Policies the client holds (PO). */
    policies: readonly {
      policyNo: string;
      effectiveDate: string | null;
      status?: string | null;
    }[];
  },
): { stage: LeadStage; applicationNo?: string; policyNo?: string } | null {
  if (lead.stage === 'LOST') return null;
  const relevant = data.applications.filter((item) =>
    lead.applicationNo
      ? item.applicationNo === lead.applicationNo
      : item.createdDate >= lead.leadDate,
  );
  const issuedApplication = relevant.find(
    (item) => item.status === ISSUED_APPLICATION || !!item.issuedDate,
  );
  // Decided 21/12/2026 (owner): a policy still waiting to be issued is not an issued contract
  const issued = data.policies.filter((item) => !awaitsIssue(item.status));
  const policy =
    issued.find((item) => item.policyNo === lead.policyNo) ??
    issued.find(
      (item) =>
        item.policyNo === issuedApplication?.policyNo ||
        // A policy known only by its number has no date yet, so it moves nothing
        (!!item.effectiveDate && item.effectiveDate >= lead.leadDate),
    );
  const target: LeadStage | null =
    issuedApplication || policy
      ? 'ISSUED'
      : relevant.length > 0
        ? 'SUBMITTED'
        : null;
  if (!target) return null;
  if (LEAD_STAGES.indexOf(target) <= LEAD_STAGES.indexOf(lead.stage))
    return null;
  const application = issuedApplication ?? relevant[0];
  return {
    stage: target,
    applicationNo: application?.applicationNo,
    policyNo: policy?.policyNo ?? issuedApplication?.policyNo ?? undefined,
  };
}
