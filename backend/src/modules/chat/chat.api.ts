/**
 * The face of the chat module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module. No module uses chat; the realtime
 * gateway learns who hears typing through the hook ChatTypingService registers (section 6.2).
 */
export { ChatModule } from './chat.module.js';
