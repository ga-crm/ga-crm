import { Injectable, Logger } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { RealtimeEvent, RealtimeService } from '../../realtime/realtime.api.js';
import type { Planned } from '../planning/import-plan.types.js';
import { ImportPlanningService } from '../planning/import-planning.service.js';
import { owned, permissionFor, scopeOf } from '../shared/import.access.js';
import { FIRST_DATA_ROW } from '../shared/import.constants.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { Import, ImportProgress } from '../shared/import.entities.js';
import { insertImportErrors, updateImport } from '../shared/import.queries.js';
import {
  addFailedStep,
  deleteCheckpoint,
  findCheckpoint,
  insertCheckpoint,
  saveCycles,
  stagedRowKeys,
} from './import-commit.queries.js';
import { batchErrors, failedKey, uncount } from './import-commit.rules.js';
import type { WriteState, WriteStep } from './import-commit.rules.js';
import { ImportFinishService } from './import-finish.service.js';
import { plannedOf, snapshotOf } from './plan-snapshot.util.js';
import { WriteStepsService } from './write-steps.service.js';

/**
 * How a run of a batched write ended: written to the end, stopped at a checkpoint because the
 * worker is shutting down, or nothing to do (already written, or closed by the stalled sweep).
 */
export type BatchRun = 'finished' | 'paused' | 'not-committing';

/** Another run of the same import moved on (a job BullMQ thought stalled, run twice). */
class Superseded extends Error {}

/** One run of a batched write, rebuilt from the checkpoint. */
interface Run {
  current: Import;
  planned: Planned;
  steps: WriteStep[];
  write: WriteState;
  progress: ImportProgress;
  rowsByKey: Map<string, number[]>;
}

/**
 * Open question I: a large file written batch by batch, by a job on the `imports` queue of the
 * worker-heavy process (G7 stage 3). Each batch is its own transaction and moves the checkpoint
 * (imports.progress, import_checkpoints) in that same transaction, so a retried or restarted job
 * resumes after the last committed batch with the plan of the first attempt.
 */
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
   * that fails is reported on every row it held, and the others still go in. `stopping` is asked
   * before each batch (section 8.2: a shutdown waits for one batch, not the whole file).
   */
  async writeInBatches(
    actor: Actor,
    id: string,
    stopping: () => boolean = () => false,
  ): Promise<BatchRun> {
    const run = await this.tenantDb.run(scopeOf(actor), (db) =>
      this.resume(actor, id, db),
    );
    if (!run) return 'not-committing';
    this.announce(actor, id, run.progress, false);

    try {
      for (let index = run.progress.done; index < run.steps.length; index++) {
        if (stopping()) return 'paused';
        await this.writeStep(actor, run, index);
        this.announce(actor, id, run.progress, false);
      }
    } catch (error) {
      if (error instanceof Superseded) return 'not-committing';
      throw error;
    }

    const finished = await this.tenantDb.run(scopeOf(actor), async (db) => {
      const locked = await owned(actor, id, db, true);
      // The stalled sweep, or another run, may have closed it already
      if (locked.status !== ImportStatus.Committing) return false;
      await this.finishing.finish(
        actor,
        locked,
        run.planned,
        run.write,
        db,
        run.progress,
      );
      await deleteCheckpoint(db, locked.tenantId, id);
      return true;
    });
    if (!finished) return 'not-committing';
    this.announce(actor, id, run.progress, true);
    return 'finished';
  }

  /**
   * Section 8.2: the import is read again and the uploader's right checked again. The first run
   * plans and saves the plan; a later one takes it back with the batches that failed.
   */
  private async resume(
    actor: Actor,
    id: string,
    db: EntityManager,
  ): Promise<Run | undefined> {
    const current = await owned(actor, id, db, true);
    if (!actor.permissions.includes(permissionFor(current.kind)))
      throw forbidden();
    if (current.status !== ImportStatus.Committing) return undefined;

    const rowsByKey = new Map<string, number[]>();
    for (const row of await stagedRowKeys(db, current.tenantId, id)) {
      const at = failedKey(row.sheet, row.key);
      rowsByKey.set(at, [...(rowsByKey.get(at) ?? []), row.row_no]);
    }
    const saved = await findCheckpoint(db, current.tenantId, id);
    const planned = saved
      ? plannedOf(saved.plan)
      : await this.planning.plan(actor, current, db);
    if (!saved)
      await insertCheckpoint(db, current.tenantId, id, snapshotOf(planned));

    const write: WriteState = { cycles: saved?.cycles ?? 0, failed: new Set() };
    // The same clock as the request that confirmed it, so a retry writes the same dates
    const now = current.committedAt ?? new Date();
    const steps = this.writeSteps.steps(
      actor,
      current,
      planned,
      now,
      write,
      true,
    );
    // Batches that failed in an earlier attempt count as failed again
    for (const index of saved?.failed_steps ?? [])
      if (steps[index]) this.markFailed(planned, write, steps[index]);
    const progress: ImportProgress = {
      done: current.progress?.done ?? 0,
      total: steps.length,
      failedBatches: current.progress?.failedBatches ?? 0,
      failedRows: current.progress?.failedRows ?? 0,
    };
    // Under the lock, so a second run reading it later sees how far the first one got
    await updateImport(db, current.tenantId, id, { progress: { ...progress } });
    return { current, planned, steps, write, progress, rowsByKey };
  }

  /**
   * One batch in its own transaction, with the checkpoint. The import row is locked first and
   * must still be at this step, so two runs of one import never write the same batch.
   */
  private async writeStep(actor: Actor, run: Run, index: number) {
    const { current, steps, write, progress } = run;
    const step = steps[index];
    const claim = async (db: EntityManager) => {
      const locked = await owned(actor, current.id, db, true);
      if (
        locked.status !== ImportStatus.Committing ||
        (locked.progress?.done ?? 0) !== index
      )
        throw new Superseded();
    };
    const cyclesBefore = write.cycles;
    try {
      await this.tenantDb.run({ tenantId: current.tenantId }, async (db) => {
        await claim(db);
        await step.run(db);
        await updateImport(db, current.tenantId, current.id, {
          progress: { ...progress, done: index + 1 },
        });
        if (write.cycles !== cyclesBefore)
          await saveCycles(db, current.tenantId, current.id, write.cycles);
      });
      progress.done = index + 1;
      return;
    } catch (error) {
      if (error instanceof Superseded) throw error;
      write.cycles = cyclesBefore;
      this.logger.warn(
        `Import ${current.id}: a batch failed: ${String(error)}`,
      );
    }

    const errors = batchErrors(current, step, run.rowsByKey);
    const next: ImportProgress = {
      ...progress,
      done: index + 1,
      failedBatches: progress.failedBatches + 1,
      failedRows:
        progress.failedRows +
        new Set(
          errors
            .filter((item) => item.row >= FIRST_DATA_ROW)
            .map((item) => `${item.sheet}:${item.row}`),
        ).size,
    };
    await this.tenantDb.run({ tenantId: current.tenantId }, async (db) => {
      await claim(db);
      await insertImportErrors(db, errors);
      await updateImport(db, current.tenantId, current.id, { progress: next });
      await addFailedStep(db, current.tenantId, current.id, index);
    });
    this.markFailed(run.planned, write, step);
    Object.assign(progress, next);
  }

  /** The rows of a failed batch are not written: they come off the counts and out of history. */
  private markFailed(planned: Planned, write: WriteState, step: WriteStep) {
    for (const item of step.items)
      write.failed.add(failedKey(item.sheet, item.key ?? ''));
    uncount(planned, step);
  }

  /**
   * Tells the uploader's open tabs how far the write got, through Redis to the sockets the API
   * holds, since this runs in the worker.
   */
  private announce(
    actor: Actor,
    importId: string,
    progress: ImportProgress,
    finished: boolean,
  ) {
    this.realtime.toUsers([actor.id], RealtimeEvent.ImportProgress, {
      importId,
      ...progress,
      finished,
    });
  }
}
