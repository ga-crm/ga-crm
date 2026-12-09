import { fileDate } from '../../../common/xlsx.js';
import type { Lead } from '../shared/lead.entities.js';

/** What a row of the lead file needs beyond the lead itself. */
export interface LeadFileLookups {
  /** PDP-3: the phone as this person may see it (masked unless the lead is theirs or they are the GA director). */
  phoneOf: (lead: Lead) => string;
  agentNames: ReadonlyMap<string, string>;
  campaignNames: ReadonlyMap<string, string>;
  /** The GA's labels of the interest and care status codes (OPT-1). */
  interestLabels: ReadonlyMap<string, string>;
  careLabels: ReadonlyMap<string, string>;
}

/**
 * One lead as a row of the lead file, in the order of `LEAD_FILE_HEADERS`. Every cell is text, so
 * a phone keeps its leading zero and a date reads dd/mm/yyyy (DATA-2); the file can be uploaded
 * again as it is.
 */
export function leadFileRow(lead: Lead, lookups: LeadFileLookups): string[] {
  return [
    // "Tên FC": the agent's name; their code when the name is unknown, so an import still matches
    lead.assignedAgentCode
      ? (lookups.agentNames.get(lead.assignedAgentCode) ??
        lead.assignedAgentCode)
      : '',
    // "NGÀY CẬP NHẬT LEAD": the day the lead last changed
    fileDate(lead.updatedAt),
    lead.fullName,
    lookups.phoneOf(lead),
    lead.phoneSource ?? '',
    lead.province ?? '',
    lead.source,
    lead.interest
      ? (lookups.interestLabels.get(lead.interest) ?? lead.interest)
      : '',
    lead.careStatus
      ? (lookups.careLabels.get(lead.careStatus) ?? lead.careStatus)
      : '',
    lead.campaignId ? (lookups.campaignNames.get(lead.campaignId) ?? '') : '',
    lead.progressNote ?? '',
  ];
}
