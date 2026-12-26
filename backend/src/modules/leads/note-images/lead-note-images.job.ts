import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { QueueService } from '../../../core/queue/queue.service.js';
import { TenantRegistryService } from '../../tenants/tenants.api.js';
import { LeadNoteImagesService } from './lead-note-images.service.js';

/**
 * Decided 17/12/2026: every hour, on the `maintenance` queue, the images uploaded more than a day
 * ago that no note and no description carries are removed, in every active GA. Removing by age only, a second run
 * finds nothing left.
 */
@Injectable()
export class LeadNoteImagesJob implements OnModuleInit {
  private readonly logger = new Logger(LeadNoteImagesJob.name);

  constructor(
    private readonly tenantRegistry: TenantRegistryService,
    private readonly images: LeadNoteImagesService,
    private readonly queues: QueueService,
  ) {}

  /** Run by the worker only; tests call tick() with a fixed clock. */
  onModuleInit(): void {
    this.queues.schedule({ queue: 'maintenance', name: 'lead-note-images', cron: '40 * * * *', run: () => this.tick() });
  }

  async tick(now = new Date()): Promise<number> {
    let removed = 0;
    for (const tenantId of await this.tenantRegistry.activeIds()) removed += await this.images.removeWaiting(tenantId, now);
    if (removed > 0) this.logger.log(`Removed ${removed} images nothing carried`);
    return removed;
  }
}
