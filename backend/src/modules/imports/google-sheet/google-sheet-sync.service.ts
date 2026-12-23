import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { Role } from '../../../common/rbac.js';
import type { Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { SessionsService } from '../../auth/auth.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { activeUserIdsWithRoles } from '../../users/users.api.js';
import { ImportCommitService } from '../commit/import-commit.service.js';
import { MAX_ROWS_PER_IMPORT } from '../shared/import.constants.js';
import { ImportStatus } from '../shared/import.entities.js';
import { findImport, findOwnedImport } from '../shared/import.queries.js';
import { maySync } from './google-sheet.access.js';
import { GoogleSheetImportService } from './google-sheet-import.service.js';
import { GoogleSheetReaderService } from '../google-sheet-reading/google-sheet-reader.service.js';
import {
  hashFor,
  keptRows,
  rowHash,
  rowsToCheck,
} from '../google-sheet-reading/google-sheet-rows.rules.js';
import type { SheetRow } from '../google-sheet-reading/google-sheet-rows.rules.js';
import {
  claimLink,
  dropUnwritten,
  findLink,
  finishRun,
  releaseLink,
  rowsNotNewer,
  sheetProblems,
} from './google-sheet.queries.js';
import type {
  ClaimedLink,
  RunOutcome,
  SheetKind,
} from './google-sheet.types.js';

/** Longer than any run: a run cut off by a restart lets the next one start after this. */
const RUN_MINUTES = 10;
const NOBODY = '00000000-0000-0000-0000-000000000000';
/** Not a failure of the sheet: nothing is stored about it. */
class StillWriting extends ApiException {
  constructor() {
    super(HttpStatus.CONFLICT, ErrorCode.GoogleSheetBusy);
  }
}

/** The screen of each sheet, where its warning leads. */
const PAGES: Readonly<Record<SheetKind, string>> = {
  LEADS: '/leads/google-sheet',
  CLIENTS: '/clients/google-sheet',
};

const codeOf = (error: ApiException): string =>
  (error.getResponse() as { error: string }).error;

const clean = (values: Partial<RunOutcome> & Pick<RunOutcome, 'status'>) => ({
  errorCode: null,
  errorDetail: null,
  openImportId: null,
  ...values,
});

/**
 * Decided 23/12/2026 (owner): one run of the sync. New and changed rows go through the same checks
 * as a lead or client file (sections 12.2 to 12.4) as an import of their own. With any error or warning nothing is
 * written, for the whole sheet, until a later run finds none; without, they are written at once.
 */
@Injectable()
export class GoogleSheetSyncService {
  private readonly logger = new Logger(GoogleSheetSyncService.name);

  constructor(
    private readonly tenantDb: TenantDb,
    private readonly reader: GoogleSheetReaderService,
    private readonly sessions: SessionsService,
    private readonly sheetImports: GoogleSheetImportService,
    private readonly commits: ImportCommitService,
    private readonly notifications: NotificationsService,
  ) {}

  /** `checkOnly` reads and checks, and writes nothing even when all is well. */
  async run(scope: Scope, kind: SheetKind, checkOnly = false): Promise<void> {
    const link = await this.tenantDb.run(scope, (db) =>
      claimLink(db, scope.tenantId, kind, RUN_MINUTES),
    );
    if (!link) {
      const known = await this.tenantDb.run(scope, (db) =>
        findLink(db, scope.tenantId, kind),
      );
      if (!known) throw notFound();
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.GoogleSheetBusy);
    }
    try {
      await this.process(scope, link, checkOnly);
    } catch (error) {
      if (
        !(error instanceof ApiException) ||
        error instanceof StillWriting ||
        this.passes(link, error)
      ) {
        await this.tenantDb.run(scope, (db) =>
          releaseLink(db, scope.tenantId, kind),
        );
        throw error;
      }
      await this.end(scope, link, this.failure(error));
    }
  }

  /**
   * Decided 24/12/2026 (owner): Google being out of reach for a moment does not take the place of a
   * problem already on screen, which would be told all over again at the next round.
   */
  private passes(link: ClaimedLink, error: ApiException): boolean {
    return (
      codeOf(error) === ErrorCode.GoogleUnavailable &&
      ['BLOCKED', 'FAILED'].includes(link.status) &&
      link.errorCode !== ErrorCode.GoogleUnavailable
    );
  }

  private async process(
    scope: Scope,
    link: ClaimedLink,
    checkOnly: boolean,
  ): Promise<void> {
    const owner = await this.sessions.loadActor(link.ownerId);
    if (owner?.tenantId !== scope.tenantId || !maySync(owner, link.kind))
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.GoogleSheetOwner);

    const taken = await this.takenRows(scope, link);
    // A large batch is still being written (open question I): this round leaves it to the next
    if (!taken) throw new StillWriting();
    const data = await this.reader.data(link);
    const fields = link.columns.map(({ field }) => field);
    const rows = rowsToCheck(data.rows, taken, link.kind, fields);
    if (rows.length > MAX_ROWS_PER_IMPORT)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ImportTooLarge);
    await this.tenantDb.run(scope, (db) =>
      dropUnwritten(db, scope.tenantId, link.kind),
    );
    const takenIn = this.takenIn(link, data.rows, rows);
    if (rows.length === 0) {
      await this.end(
        scope,
        link,
        clean({ status: checkOnly ? 'CHECKED' : 'OK', ...takenIn() }),
      );
      return;
    }

    const importId = await this.sheetImports.check(owner, link, data, rows);
    const { total } = await this.tenantDb.run(scope, (db) =>
      sheetProblems(db, scope.tenantId, importId, 1),
    );
    if (total > 0) {
      await this.end(
        scope,
        link,
        clean({ status: 'BLOCKED', openImportId: importId }),
        total,
      );
      return;
    }
    if (checkOnly) {
      await this.end(
        scope,
        link,
        clean({ status: 'CHECKED', openImportId: importId }),
      );
      return;
    }
    await this.tenantDb.run(scope, async (db) => {
      const found = await findOwnedImport(
        db,
        scope.tenantId,
        importId,
        owner.id,
        true,
      );
      if (found?.status !== ImportStatus.Validated) throw notFound();
      const notNewer = await rowsNotNewer(db, scope.tenantId, importId);
      await this.commits.write(owner, found, new Date(), db);
      // With the write, so rows taken in are never read twice, nor lost when it rolls back
      await finishRun(
        db,
        scope.tenantId,
        link.kind,
        clean({
          status: 'OK',
          writtenImportId: importId,
          ...takenIn(notNewer),
        }),
      );
    });
  }

  /**
   * What the link remembers of a run, once its rows are in: every row, and those the CRM did not
   * follow. The first time a sheet is read, the leads the CRM already has are no edits.
   */
  private takenIn(
    link: ClaimedLink,
    all: readonly SheetRow[],
    checked: readonly SheetRow[],
  ) {
    const fields = link.columns.map(({ field }) => field);
    const before = link.keptRows.map(({ row, hash }) => ({
      row,
      hash: hashFor(hash, link.hashFields, fields),
    }));
    const first = link.rowHashes.length === 0;
    return (notNewer: ReadonlySet<number> = new Set()) => {
      const rowHashes = all.map((row) => rowHash(row, fields));
      const same =
        rowHashes.join() === link.rowHashes.join() &&
        fields.join() === link.hashFields.join();
      return {
        ...(!same && { rowHashes, hashFields: fields }),
        keptRows: keptRows(
          before,
          all,
          new Set(checked),
          first ? new Set() : notNewer,
          fields,
        ),
      };
    };
  }

  /**
   * The rows taken in by earlier runs; null while the last one is still being written. A batched
   * write that lost rows starts over: those already in the CRM are not newer, so they stay as
   * they are (IMP-26).
   */
  private takenRows(
    scope: Scope,
    link: ClaimedLink,
  ): Promise<ReadonlySet<string> | null> {
    const fields = link.columns.map(({ field }) => field);
    const hashes = () =>
      new Set(
        link.rowHashes.map((hash) => hashFor(hash, link.hashFields, fields)),
      );
    const id = link.writtenImportId;
    if (!id) return Promise.resolve(hashes());
    return this.tenantDb.run(scope, async (db) => {
      const last = await findImport(db, scope.tenantId, id);
      if (last?.status === ImportStatus.Committing) return null;
      const progress = last?.progress;
      const lost =
        !!progress &&
        (progress.failedRows > 0 || progress.done < progress.total);
      return lost ? new Set<string>() : hashes();
    });
  }

  private failure(error: ApiException): RunOutcome {
    const body = error.getResponse() as {
      error: string;
      issues?: { message: string }[];
    };
    return clean({
      status: 'FAILED',
      errorCode: body.error,
      errorDetail: body.issues?.[0]?.message.slice(0, 500) ?? null,
    });
  }

  /** Stores how the run ended; the GA director and Admin hear of a problem once, when it starts. */
  private async end(
    scope: Scope,
    link: ClaimedLink,
    outcome: RunOutcome,
    problems = 0,
  ): Promise<void> {
    await this.tenantDb.run(scope, async (db) => {
      await finishRun(db, scope.tenantId, link.kind, outcome);
      const known =
        link.status === outcome.status && link.errorCode === outcome.errorCode;
      const trouble = ['BLOCKED', 'FAILED'].includes(outcome.status);
      // Google being out of reach passes by itself: the page shows it, nobody is called
      if (
        !link.enabled ||
        !trouble ||
        known ||
        outcome.errorCode === ErrorCode.GoogleUnavailable
      )
        return;
      await this.tell(scope, link.kind, outcome, problems, db);
    });
    if (outcome.status === 'FAILED')
      this.logger.warn(`Google Sheet sync failed: ${outcome.errorCode}`);
  }

  private async tell(
    scope: Scope,
    kind: SheetKind,
    outcome: RunOutcome,
    problems: number,
    db: EntityManager,
  ): Promise<void> {
    const people = await activeUserIdsWithRoles(db, scope.tenantId, NOBODY, [
      Role.GAD,
      Role.Admin,
    ]);
    await this.notifications.notifyLater(
      scope,
      people.map((person) => person.id),
      {
        type: 'SHEET_SYNC',
        data: { kind: outcome.status, sheet: kind, count: problems },
        link: PAGES[kind],
      },
      db,
    );
  }
}
