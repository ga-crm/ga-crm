import { isSystemCare, stageFor } from '../shared/lead.rules.js';
import type {
  ExistingLead,
  LeadHistoryRow,
  ParsedLeadRow,
} from './lead-import-plan.rules.js';

/** Steps of planLeads: the values a file row gives a lead (section 12.4). */

const COPIED = [
  'fullName',
  'source',
  'externalId',
  'phoneSource',
  'lostReason',
  'messageStatus',
  'followUp10d',
  'followUp15d',
  'followUp20d',
  'handlingNote',
  'cdytStats',
  'cdytProfile',
  'registeredAt',
  'gender',
  'email',
  'age',
  'province',
  'valueVnd',
  'extraInfo',
  'refLink',
  'productInterest',
  'productSecondary',
] as const;

/** The plain fields a row gives, when its cell is not blank. */
export function copied(data: ParsedLeadRow): Partial<ParsedLeadRow> {
  const values: Record<string, unknown> = {};
  for (const field of COPIED) {
    if (data[field] !== undefined) values[field] = data[field];
  }
  return values;
}

/** The interest, care status and stage an update row leaves, with the history of what changed. */
export function classificationChange(data: ParsedLeadRow, current: ExistingLead) {
  const history: LeadHistoryRow[] = [];
  const interest = data.interest ?? current.interest;
  const careStatus = data.careStatus ?? current.careStatus;
  const interestChanged =
    !!data.interest && data.interest !== current.interest;
  const careChanged =
    !!data.careStatus && data.careStatus !== current.careStatus;
  if (interestChanged) {
    history.push({
      field: 'interest',
      oldValue: current.interest,
      newValue: data.interest,
    });
  }
  if (careChanged) {
    history.push({
      field: 'careStatus',
      oldValue: current.careStatus,
      newValue: data.careStatus,
    });
  }
  // OPT-7, as the manual update: only a new interest or a new system care status moves the
  // stage, so a row repeating what the lead already has never brings a LOST lead back
  const drivesStage =
    interestChanged || (careChanged && isSystemCare(careStatus));
  const stage = drivesStage
    ? stageFor(careStatus, interest, current.stage)
    : current.stage;
  if (stage !== current.stage) {
    history.push({
      field: 'stage',
      oldValue: current.stage,
      newValue: stage,
    });
  }
  return { history, careStatus, stage };
}
