/**
 * The face of the clients module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export { LIST_SIGNALS, SIGNAL_CODES } from './care/care-signals.rules.js';
export { ImportFilesService } from './care/import-files.service.js';
export type {
  ImportFileReader,
  UploadReader,
} from './care/import-files.service.js';
export { LeadLinkService } from './lead-link/lead-link.service.js';
export { ListClientsQueryDto } from './list/client-list.dto.js';
export { ClientListService } from './list/client-list.service.js';
export { ClientDetailService } from './profile/client-detail.service.js';
export { ClientAccess } from './shared/client.access.js';
export {
  APPLICATION_KEY,
  APPLICATION_STATUSES,
  CLIENT_CODE,
  CLIENT_TIERS,
  GENDERS,
  MARITAL_STATUSES,
  POLICY_NO,
  PREMIUM_FREQUENCIES,
  SUCCESS_ACTIVITY_STATUSES,
  SUCCESS_ACTIVITY_TYPES,
} from './shared/client.constants.js';
export type { SuccessActivityType } from './shared/client.constants.js';
export type { Application, Client, Policy } from './shared/client.entities.js';
export { insertRecordChanges } from './shared/client.queries.js';
export {
  issuedApe,
  ownedClients,
  policiesDueBetween,
  premiumsDue,
  signalClients,
  taskClients,
} from './shared/client-lookups.queries.js';
export { isActiveStatus, isLapsedStatus } from './shared/client-links.rules.js';
export { ClientLinksService } from './shared/client-links.service.js';
export { ActivityImportService } from './success-import/activity-import.service.js';
export {
  clientsByCodeOrId,
  knownSuccessCodes,
  storedApplications,
  storedPolicies,
  successCodesOf,
} from './success-import/success-stored.queries.js';
export { handoverId } from './sheet-sync/handover.rules.js';
export type {
  Handover,
  WantedHandover,
} from './sheet-sync/handover.rules.js';
export { SuccessImportService } from './success-import/success-import.service.js';
export { planActivities } from './success-import/activity-plan.rules.js';
export type {
  ActivityPlan,
  ParsedActivityRow,
} from './success-import/activity-plan.rules.js';
export {
  planSuccess,
  refId,
  storedRef,
  SUCCESS_SHEETS,
} from './success-import/success-plan.rules.js';
export type {
  ExistingApplication,
  ExistingClient,
  ExistingPolicy,
  ParsedApplicationRow,
  ParsedClientRow,
  ParsedPolicyRow,
  ParsedProductRow,
  PlanIssue,
  SheetResult,
  SuccessPlan,
  SuccessPlanInput,
} from './success-import/success-plan.types.js';
export { ClientTagService } from './tag/client-tag.service.js';
export { ClientsModule } from './clients.module.js';
