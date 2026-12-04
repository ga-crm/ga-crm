/**
 * The face of the presence module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export { PresenceModule } from './presence.module.js';
export { PresenceService } from './online/presence.service.js';
