import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.api.js';
import { AccessService } from './reach/access.service.js';

/**
 * Who may see and do what: rules every module asks. It reads the agent tree for a line manager's
 * line (decided 15/12/2026) and depends on no other module but the tree.
 */
@Module({
  imports: [AgentsModule],
  providers: [AccessService],
  exports: [AccessService],
})
export class AccessModule {}
