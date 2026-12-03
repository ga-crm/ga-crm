import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { QueueService } from '../../../core/queue/queue.service.js';
import { TenantRegistryService } from '../../tenants/tenants.api.js';
import { LeadRemovalService } from './lead-removal.service.js';

/**
 * LEAD-40 (G7 stage 5): every night at 03:15 Vietnam time, on the `maintenance` queue, each active
 * GA's bin is emptied of the leads deleted more than 30 days ago, one transaction and one audit
 * row per GA, as the morning reminder round did before. Nobody is told, so the hour does not
 * matter; a lead is still gone the first round after its 30 days. Deleting by age only, a second
 * run finds nothing left.
 */
@Injectable()
export class LeadPurgeJob implements OnModuleInit {
  private readonly logger = new Logger(LeadPurgeJob.name);

  constructor(
    private readonly tenantRegistry: TenantRegistryService,
    private readonly removal: LeadRemovalService,
    private readonly queues: QueueService,
  ) {}

  /** Run by the worker only; tests call tick() with a fixed clock. */
  onModuleInit(): void {
    this.queues.schedule({
      queue: 'maintenance',
      name: 'lead-purge',
      cron: '15 3 * * *',
      run: () => this.tick(),
    });
  }

  /** Purges every active GA; returns how many leads went. */
  async tick(now = new Date()): Promise<number> {
    let purged = 0;
    for (const tenantId of await this.tenantRegistry.activeIds())
      purged += await this.removal.purge({ tenantId }, now);
    if (purged > 0) this.logger.log(`Purged ${purged} deleted leads`);
    return purged;
  }
}
