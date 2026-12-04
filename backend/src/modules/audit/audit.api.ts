/**
 * The face of the audit module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export { AuditAction, AuditService } from './log/audit.service.js';
export { hasActed } from './log/audit-log.queries.js';
export { AuditPeopleService } from './viewer/audit-people.service.js';
export type { AuditPeople, AuditPerson } from './viewer/audit-people.service.js';
