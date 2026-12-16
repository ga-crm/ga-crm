/**
 * The face of the assignments module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export { AssignmentAppliersService } from './requests/assignment-appliers.service.js';
export {
  approveSupportRequests,
  dropRemovedLeads,
  waitingLeaveRequest,
  waitingSupportRequest,
} from './requests/assignment-requests.queries.js';
export { assignsOutright } from './requests/assignment-requests.rules.js';
export { requestAssignment } from './requests/request-assignment.service.js';
export { AssignmentsModule } from './assignments.module.js';
