/**
 * The face of the auth module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export { AuthModule } from './auth.module.js';
export { MfaService } from './mfa/mfa.service.js';
export { MfaSwitchService } from './sign-in/mfa-switch.service.js';
export { SessionsService } from './sign-in/sessions.service.js';
export type { MfaSwitch } from './sign-in/mfa-switch.service.js';
