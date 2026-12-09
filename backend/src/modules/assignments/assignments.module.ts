import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.api.js';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { AssignmentAppliersService } from './requests/assignment-appliers.service.js';
import { AssignmentsController } from './requests/assignment-requests.controller.js';
import { AssignmentsService } from './requests/assignment-requests.service.js';
import { RemovedAgentRequestsService } from './requests/removed-agent-requests.service.js';

/**
 * Decided 27/11/2026: the GA director approves the assignments others ask for. The lead and client
 * modules import this one and register how an approved request is applied.
 */
@Module({
  imports: [AgentsModule, NotificationsModule],
  controllers: [AssignmentsController],
  providers: [
    AssignmentsService,
    AssignmentAppliersService,
    RemovedAgentRequestsService,
  ],
  exports: [AssignmentAppliersService],
})
export class AssignmentsModule {}
