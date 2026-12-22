/**
 * The face of the leads module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export {
  AddActivityDto,
  AddCommentDto,
  AddNoteDto,
  MentionQueryDto,
} from './activity/lead-activity.dto.js';
export { TaskStoreService } from './activity/task-store.service.js';
export { LeadReleaseService } from './assignment/lead-release.service.js';
export type { TaskStore } from './activity/task-store.service.js';
export {
  campaignFacets,
  campaignHasLeads,
  insertSeminarContacts,
  leadCountsByCampaign,
  visibleLeads,
} from './campaign/campaign-leads.queries.js';
export type { Visible } from './campaign/campaign-leads.queries.js';
export {
  matchAgent,
  planLeads,
  rowInstant,
} from './import/lead-import-plan.rules.js';
export type {
  ExistingLead,
  LeadPlan,
  ParsedLeadRow,
} from './import/lead-import-plan.types.js';
export { LeadImportService } from './import/lead-import.service.js';
export {
  deleteImportedLeads,
  importedLeadsPage,
  linkedLeadCounts,
  unlinkLeadsFrom,
} from './import/lead-import-removal.queries.js';
export type { ImportedLeadRow } from './import/lead-import-removal.queries.js';
export {
  leadsToAdvance,
  linkedClientIds,
  linkedLeadOf,
  otherLinkedLead,
} from './link/lead-link.queries.js';
export { LeadCountsService } from './list/lead-counts.service.js';
export { ListLeadsQueryDto } from './list/lead-list.dto.js';
export { LeadListService } from './list/lead-list.service.js';
export { LeadOptionsService } from './options/lead-options.service.js';
export { ClientNamesService } from './pipeline/client-names.service.js';
export type { ClientNameReader } from './pipeline/client-names.service.js';
export { CreateLeadDto } from './pipeline/lead-create.dto.js';
export { LeadCreateService } from './pipeline/lead-create.service.js';
export { LeadDetailService } from './pipeline/lead-detail.service.js';
export { LeadUpdateService } from './pipeline/lead-update.service.js';
export { handoverHistory } from './pipeline/lead-handover.rules.js';
export { LeadRemovalService } from './removal/lead-removal.service.js';
export { CampaignStoreService } from './shared/campaign-store.service.js';
export type { CampaignStore, FormCampaign } from './shared/campaign-store.service.js';
export { LeadAccess } from './shared/lead.access.js';
export { LeadDeadlineService } from './shared/lead-deadline.service.js';
export { LeadReassignService } from './shared/lead-reassign.service.js';
// Notes and comments serve leads and clients alike (question C2): both write them
export { Comment, Interaction } from './shared/lead.entities.js';
export type { Lead, LeadHistory } from './shared/lead.entities.js';
export {
  LEAD_STAGES,
  PHONE_HIDDEN,
  canLinkLead,
  isOngoingCare,
  isSystemCare,
  maskPhone,
  parseCareStatus,
  parseInterest,
  phoneMatchKey,
  stageFor,
} from './shared/lead.rules.js';
export type {
  ImportLabels,
  LeadCareStatus,
  LeadInterest,
  LeadStage,
} from './shared/lead.rules.js';
export {
  appointmentsBetween,
  appointmentsSoon,
  leadNamesByIds,
  leadsNearDeadline,
  linkedLeadAgents,
  newLeadsOn,
  taskLeads,
} from './shared/lead-lookups.queries.js';
export { insertHistory, updateLead } from './shared/lead.queries.js';
export { LeadTagService } from './tag/lead-tag.service.js';
export { LeadsModule } from './leads.module.js';
// Decided 17/12/2026: platform feedback re-encodes its screenshots the same way, under the same gates
export { processImage, reserveUpload } from './note-images/image-processing.util.js';
export { sniffImage } from './note-images/lead-note-images.rules.js';
