import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { QueueService } from '../../../core/queue/queue.service.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { enabledLinks } from './google-sheet.queries.js';
import { GoogleSheetSyncService } from './google-sheet-sync.service.js';

/**
 * Decided 23/12/2026 (owner): every 15 minutes, each GA's linked Google Sheets are read. No lease: a
 * run claims its link, so a second worker or the "Đồng bộ ngay" button finds it taken.
 */
@Injectable()
export class GoogleSheetJob implements OnModuleInit {
  private readonly logger = new Logger(GoogleSheetJob.name);

  constructor(
    private readonly platformDb: PlatformDb,
    private readonly sync: GoogleSheetSyncService,
    private readonly queues: QueueService,
  ) {}

  /** Run by the worker only; tests call tick(). */
  onModuleInit(): void {
    this.queues.schedule({
      queue: 'maintenance',
      name: 'google-sheets',
      cron: '*/15 * * * *',
      run: () => this.tick(),
    });
  }

  /** One GA's trouble never keeps the others from their turn. */
  async tick(): Promise<void> {
    const links = await this.platformDb.run('scheduler', enabledLinks);
    for (const { tenantId, kind } of links)
      try {
        await this.sync.run({ tenantId }, kind);
      } catch (error) {
        this.logger.warn(
          `Google Sheet (${kind}) of GA ${tenantId}: ${error instanceof Error ? error.message : 'failed'}`,
        );
      }
  }
}
