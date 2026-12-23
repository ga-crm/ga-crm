import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.api.js';
import { AuthModule } from '../auth/auth.api.js';
import { ClientsModule } from '../clients/clients.api.js';
import { ProductsModule } from '../products/products.api.js';
import { LeadsModule } from '../leads/leads.api.js';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { GoogleSheetsAdapter } from './adapters/google-sheets.adapter.js';
import { GoogleSheets } from './adapters/google-sheets.port.js';
import { GoogleSheetController } from './google-sheet/google-sheet.controller.js';
import { GoogleSheetHandoverService } from './google-sheet/google-sheet-handover.service.js';
import { GoogleSheetImportService } from './google-sheet/google-sheet-import.service.js';
import { GoogleSheetJob } from './google-sheet/google-sheet.job.js';
import { GoogleSheetLinkService } from './google-sheet/google-sheet-link.service.js';
import { GoogleSheetReaderService } from './google-sheet-reading/google-sheet-reader.service.js';
import { GoogleSheetSyncService } from './google-sheet/google-sheet-sync.service.js';
import { ImportBatchesService } from './commit/import-batches.service.js';
import { ImportCommitController } from './commit/import-commit.controller.js';
import { ImportCommitJob } from './commit/import-commit.job.js';
import { ImportCommitService } from './commit/import-commit.service.js';
import { ImportFinishService } from './commit/import-finish.service.js';
import { ImportReviewController } from './review/import-review.controller.js';
import { ImportRevertService } from './review/import-revert.service.js';
import { ImportRowReviewService } from './review/import-row-review.service.js';
import { ImportReviewService } from './review/import-review.service.js';
import { StalledImportsJob } from './commit/stalled-imports.job.js';
import { WriteStepsService } from './commit/write-steps.service.js';
import { ImportPlanningService } from './planning/import-planning.service.js';
import { ImportValidationController } from './planning/import-validation.controller.js';
import { ImportValidationService } from './planning/import-validation.service.js';
import { SuccessPlanningService } from './planning/success-planning.service.js';
import { ImportHistoryService } from './sessions/import-history.service.js';
import { ImportRowsService } from './sessions/import-rows.service.js';
import { ImportSessionService } from './sessions/import-session.service.js';
import { ImportSessionsController } from './sessions/import-sessions.controller.js';
import { ImportHooksService } from './shared/import-hooks.service.js';
import { ImportTemplatesController } from './templates/import-templates.controller.js';
import { ImportTemplatesService } from './templates/import-templates.service.js';

/** Chapter 12: Success files, lead files and the agent tree, through one flow. */
@Module({
  imports: [
    AgentsModule,
    LeadsModule,
    ClientsModule,
    AuthModule,
    ProductsModule,
    NotificationsModule,
  ],
  // Express matches routes in this order: `imports/lead-setup` and `imports/google-sheet` come
  // before `imports/:id`
  controllers: [
    GoogleSheetController,
    ImportTemplatesController,
    ImportSessionsController,
    ImportValidationController,
    ImportCommitController,
    ImportReviewController,
  ],
  providers: [
    ImportHooksService,
    ImportTemplatesService,
    ImportSessionService,
    ImportRowsService,
    ImportHistoryService,
    SuccessPlanningService,
    ImportPlanningService,
    ImportValidationService,
    WriteStepsService,
    ImportFinishService,
    ImportBatchesService,
    ImportCommitService,
    ImportReviewService,
    ImportRevertService,
    ImportRowReviewService,
    ImportCommitJob,
    StalledImportsJob,
    { provide: GoogleSheets, useClass: GoogleSheetsAdapter },
    GoogleSheetReaderService,
    GoogleSheetLinkService,
    GoogleSheetHandoverService,
    GoogleSheetImportService,
    GoogleSheetSyncService,
    GoogleSheetJob,
  ],
})
export class ImportsModule {}
