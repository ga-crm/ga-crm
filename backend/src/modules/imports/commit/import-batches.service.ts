import { Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { RealtimeEvent, RealtimeService } from '../../realtime/realtime.api.js';
import { ImportPlanningService } from '../planning/import-planning.service.js';
import { owned, scopeOf } from '../shared/import.access.js';
import { FIRST_DATA_ROW } from '../shared/import.constants.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { Import, ImportProgress } from '../shared/import.entities.js';
import {
  importOrFail,
  insertImportErrors,
  updateImport,
} from '../shared/import.queries.js';
import { stagedRowKeys } from './import-commit.queries.js';
import { batchErrors, failedKey, uncount } from './import-commit.rules.js';
import type { WriteState } from './import-commit.rules.js';
import { ImportFinishService } from './import-finish.service.js';
import { WriteStepsService } from './write-steps.service.js';

/** Open question I: a large file written batch by batch, in the background of the API process. */
@Injectable()
export class ImportBatchesService {
  private readonly logger = new Logger(ImportBatchesService.name);

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly realtime: RealtimeService,
    private readonly planning: ImportPlanningService,
    private readonly writeSteps: WriteStepsService,
    private readonly finishing: ImportFinishService,
  ) {}

  /**
   * Open question I: the background half of a large commit. Each step commits on its own; a step
   * that fails is reported on every row it held, and the others still go in.
   */
  async writeInBatches(actor: Actor, id: string, now: Date) {
    const scope = scopeOf(actor);
    const { current, planned, rowsByKey } = await this.tenantDb.run(
      scope,
      async (db) => {
        const found = await importOrFail(db, scope.tenantId, id);
        const keyed = await stagedRowKeys(db, scope.tenantId, id);
        const byKey = new Map<string, number[]>();
        for (const row of keyed) {
          const at = failedKey(row.sheet, row.key);
          byKey.set(at, [...(byKey.get(at) ?? []), row.row_no]);
        }
        return {
          current: found,
          planned: await this.planning.plan(actor, found, db),
          rowsByKey: byKey,
        };
      },
    );
    const write: WriteState = { cycles: 0, failed: new Set() };
    const steps = this.writeSteps.steps(
      actor,
      current,
      planned,
      now,
      write,
      true,
    );
    const progress: ImportProgress = {
      done: 0,
      total: steps.length,
      failedBatches: 0,
      failedRows: 0,
    };
    await this.tellProgress(actor, current, progress);

    for (const step of steps) {
      try {
        await this.tenantDb.run(scope, (db) => step.run(db));
      } catch (error) {
        this.logger.warn(`Import ${id}: a batch failed: ${String(error)}`);
        const errors = batchErrors(current, step, rowsByKey);
        for (const item of step.items)
          write.failed.add(failedKey(item.sheet, item.key ?? ''));
        uncount(planned, step);
        progress.failedBatches++;
        progress.failedRows += new Set(
          errors
            .filter((item) => item.row >= FIRST_DATA_ROW)
            .map((item) => `${item.sheet}:${item.row}`),
        ).size;
        await this.tenantDb.run(scope, (db) => insertImportErrors(db, errors));
      }
      progress.done++;
      await this.tellProgress(actor, current, progress);
    }

    await this.tenantDb.run(scope, async (db) => {
      const locked = await owned(actor, id, db, true);
      // The stale-run sweep may have closed it already
      if (locked.status !== ImportStatus.Committing) return;
      await this.finishing.finish(actor, locked, planned, write, db, progress);
    });
    this.realtime.toUsers([actor.id], RealtimeEvent.ImportProgress, {
      importId: id,
      ...progress,
      finished: true,
    });
  }

  /** Saves how far a batched write got and tells the uploader's open tabs. */
  private async tellProgress(
    actor: Actor,
    current: Import,
    progress: ImportProgress,
  ) {
    await this.tenantDb.run({ tenantId: current.tenantId }, (db) =>
      updateImport(db, current.tenantId, current.id, {
        progress: { ...progress },
      }),
    );
    this.realtime.toUsers([actor.id], RealtimeEvent.ImportProgress, {
      importId: current.id,
      ...progress,
      finished: false,
    });
  }
}
