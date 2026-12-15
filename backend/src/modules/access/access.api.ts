/**
 * The access module's face (docs/kien-truc-backend.md, section 6.1): who may see and do what.
 * Other modules import from here only.
 */
export { AccessModule } from './access.module.js';
export { AccessService } from './reach/access.service.js';
export {
  CLOSED_CARE,
  departedCodesSql,
} from './departed/departed-codes.queries.js';
export {
  actorOf,
  DEFAULT_GRANTS,
  DIRECTOR_ONLY_PERMISSIONS,
  RUNNER_ONLY_PERMISSIONS,
  directsGa,
  resolvePermissions,
  runsGa,
} from './permissions/permissions.rules.js';
export { resolveReach } from './reach/reach.rules.js';
export {
  hasClientBook,
  seesEveryContact,
  seesClientContactOf,
  seesPhoneOf,
} from './privacy/contact-privacy.rules.js';
