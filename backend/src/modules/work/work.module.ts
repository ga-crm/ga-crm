import { Module } from '@nestjs/common';
import { TenantsModule } from '../tenants/tenants.api.js';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { LeadsModule } from '../leads/leads.api.js';
import { ClientsModule } from '../clients/clients.api.js';
import { AgentsModule } from '../agents/agents.api.js';
import { CalendarController } from './calendar/calendar.controller.js';
import { CalendarService } from './calendar/calendar.service.js';
import { CareSignalsService } from './reminders/care-signals.service.js';
import { LeadRemindersService } from './reminders/lead-reminders.service.js';
import { RemindersJob } from './reminders/reminders.job.js';
import { TaskRemindersService } from './reminders/task-reminders.service.js';
import { TaskHooksService } from './shared/task-hooks.service.js';
import { RemovedAgentTasksService } from './shared/removed-agent-tasks.service.js';
import { TaskViewService } from './shared/task-view.service.js';
import { TasksController } from './tasks/tasks.controller.js';
import { TasksService } from './tasks/tasks.service.js';
import { TodayController } from './today/today.controller.js';
import { TodayService } from './today/today.service.js';

/** Section 9.3 (TASK): tasks outside a lead, "Hôm nay", the calendar and the reminder rounds. */
@Module({
  imports: [
    AgentsModule,
    LeadsModule,
    ClientsModule,
    NotificationsModule,
    TenantsModule,
  ],
  controllers: [TasksController, TodayController, CalendarController],
  providers: [
    TaskHooksService,
    RemovedAgentTasksService,
    TaskViewService,
    TasksService,
    TodayService,
    CalendarService,
    TaskRemindersService,
    LeadRemindersService,
    CareSignalsService,
    RemindersJob,
  ],
  exports: [RemindersJob, TodayService],
})
export class WorkModule {}
