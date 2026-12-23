import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, forbidden } from '../../../common/errors.js';
import { Permission } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { Handover } from '../../clients/clients.api.js';
import { todayInVietnam } from '../../../common/validators.js';
import { newId } from '../../../core/persistence/ids.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { owned, permissionFor, scopeOf } from '../shared/import.access.js';
import { ImportStatus } from '../shared/import.entities.js';
import type { ImportSource } from '../shared/import.entities.js';
import {
  deleteStagedRows,
  insertImportErrors,
  updateImport,
} from '../shared/import.queries.js';
import { SUCCESS_SCOPES } from '../templates/import-sheets.data.js';
import {
  mayImportProducts,
  productsOnly,
} from '../shared/import-review.rules.js';
import type { CreateImportDto } from './import-session.dto.js';
import {
  deleteStagedRowsOf,
  failOpenImports,
  insertImport,
} from './import-session.queries.js';
import { planSheets } from './import-session.rules.js';

/** IMP-2 and IMP-3 step 1: starting an import, and cancelling one that is not confirmed. */
@Injectable()
export class ImportSessionService {
  constructor(private readonly tenantDb: TenantDb) {}

  /** IMP-3 step 1: what can be imported from this file, and why the rest cannot. */
  async create(
    actor: Actor,
    dto: CreateImportDto,
    source: ImportSource = 'FILE',
    confirmed: readonly Handover[] = [],
  ) {
    const scope = scopeOf(actor);
    if (!actor.permissions.includes(permissionFor(dto.kind))) throw forbidden();
    // Decided 11/12/2026 (owner): only the GA director and Admin import the products file
    if (productsOnly(dto) && !mayImportProducts(actor)) throw forbidden();
    // Decided 11/12/2026 (owner): the agent tree file is for the GA director and Admin only (AGT-4)
    if (
      dto.kind === 'SUCCESS' &&
      dto.scope === 'AGENTS' &&
      !actor.permissions.includes(Permission.ImportsAgentTree)
    )
      throw forbidden();
    const tenantId = scope.tenantId;
    const importId = newId();
    // Decided 30/11/2026: a Success import takes the sheets of its one scope and no others
    const importScope = dto.kind === 'SUCCESS' ? (dto.scope ?? null) : null;
    const wanted: readonly string[] = importScope
      ? SUCCESS_SCOPES[importScope]
      : [];
    const { sheets, sheetErrors } = planSheets(
      actor,
      dto,
      wanted,
      importId,
      tenantId,
    );

    await this.tenantDb.run(scope, async (db) => {
      // IMP-2: starting a new import cancels this person's unconfirmed one. The Google Sheet runs
      // on its own (decided 23/12/2026): it cancels nobody's file, nor does a file cancel it
      if (source === 'FILE') await this.cancelOpen(scope, actor.id, db);
      await insertImport(db, {
        id: importId,
        tenantId,
        userId: actor.id,
        agentCode: actor.agentCode ?? null,
        kind: dto.kind,
        scope: importScope,
        // Decided 03/12/2026: only a client import reads a contract list
        agentFile: importScope === 'CLIENTS' ? (dto.agentFile ?? null) : null,
        fileName: dto.fileName,
        source,
        // Decided 06/12/2026 (owner): the import day in Vietnam time, never the client's choice
        snapshotDate: todayInVietnam(),
        status: ImportStatus.Parsing,
        sheets,
        agentMapping: dto.mapping?.agents ?? [],
        handovers:
          source === 'GOOGLE_SHEET'
            ? { confirmed: [...confirmed], wanted: [] }
            : null,
      });
      await insertImportErrors(db, sheetErrors);
    });
    return {
      id: importId,
      status: ImportStatus.Parsing,
      scope: importScope,
      sheets,
    };
  }

  private async cancelOpen(
    scope: Scope,
    userId: string,
    db: EntityManager,
  ): Promise<void> {
    const open = await failOpenImports(db, scope.tenantId, userId);
    if (open.length > 0)
      await deleteStagedRowsOf(
        db,
        scope.tenantId,
        open.map((item) => item.id),
      );
  }

  async cancel(actor: Actor, id: string): Promise<void> {
    const scope = scopeOf(actor);
    await this.tenantDb.run(scope, async (db) => {
      const current = await owned(actor, id, db, true);
      if (
        current.source !== 'FILE' ||
        (current.status !== ImportStatus.Parsing &&
          current.status !== ImportStatus.Validated)
      )
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ImportNotOpen);
      await updateImport(db, scope.tenantId, current.id, {
        status: ImportStatus.Failed,
      });
      await deleteStagedRows(db, scope.tenantId, current.id);
    });
  }
}
