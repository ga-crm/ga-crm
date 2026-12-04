/**
 * The face of the work module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export { WorkModule } from './work.module.js';
export { RemindersJob } from './reminders/reminders.job.js';
export { TodayService } from './today/today.service.js';
