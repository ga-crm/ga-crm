import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AgentsService } from '../../agents/agents.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { handoverId } from '../../clients/clients.api.js';
import type { Handover } from '../../clients/clients.api.js';
import type { Import } from '../shared/import.entities.js';
import { findImport } from '../shared/import.queries.js';
import { assertSyncs } from './google-sheet.access.js';
import type { ConfirmHandoversDto } from './google-sheet.dto.js';
import { findLink, saveHandovers } from './google-sheet.queries.js';
import type { GoogleSheetLink, SheetKind } from './google-sheet.types.js';
import { handoverOnSheet } from './google-sheet.view.js';

/** Decided 24/12/2026 (owner): only the GA director lets a sheet give a customer to someone else. */
const mayConfirm = (actor: Pick<Actor, 'roles'>): boolean =>
  actor.roles.includes(Role.GAD);

/**
 * Decided 24/12/2026 (owner): policies and clients the sheet gives to other agents than the CRM.
 * They block it like an error until the GA director confirms them, or the sheet is corrected.
 */
@Injectable()
export class GoogleSheetHandoverService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly agents: AgentsService,
    private readonly audit: AuditService,
  ) {}

  /** Those the last check found, with the names of the agents. */
  async waiting(
    actor: Actor,
    scope: Scope,
    link: GoogleSheetLink,
    found: Import,
  ) {
    const wanted = found.handovers?.wanted ?? [];
    if (wanted.length === 0) return { items: [], canConfirm: false };
    const names = new Map(
      (await this.agents.listForPicker(scope)).map((agent) => [
        agent.agentCode,
        agent.name,
      ]),
    );
    const sheets = new Map(found.sheets.map((sheet) => [sheet.name, sheet]));
    return {
      items: wanted.map((item) =>
        handoverOnSheet(link, sheets, item, (code) => names.get(code) ?? code),
      ),
      canConfirm: mayConfirm(actor),
    };
  }

  /**
   * Keeps what was confirmed for the next run. A confirmation names the agents before and after, so
   * it is worth nothing once either changed, and what is confirmed is what was on screen.
   */
  async confirm(
    actor: Actor,
    kind: SheetKind,
    dto: ConfirmHandoversDto,
  ): Promise<{ enabled: boolean }> {
    const scope = assertSyncs(actor, kind);
    if (!mayConfirm(actor)) throw forbidden();
    return this.tenantDb.run(scope, async (db) => {
      const link = await findLink(db, scope.tenantId, kind);
      if (!link) throw notFound();
      if (link.running) throw conflict(ErrorCode.GoogleSheetBusy);
      const found =
        link.status === 'BLOCKED' && link.openImportId === dto.importId
          ? await findImport(db, scope.tenantId, dto.importId)
          : null;
      const ids = new Set(dto.ids);
      const chosen: Handover[] = (found?.handovers?.wanted ?? [])
        .filter((item) => ids.has(handoverId(item)))
        .map(({ kind: what, key, from, to }) => ({ kind: what, key, from, to }));
      if (chosen.length < ids.size)
        throw conflict(ErrorCode.GoogleSheetChanged);
      await saveHandovers(db, scope.tenantId, kind, [
        ...link.handovers.filter((item) => !ids.has(handoverId(item))),
        ...chosen,
      ]);
      await this.record(actor, link, chosen, db);
      return { enabled: link.enabled };
    });
  }

  private record(
    actor: Actor,
    link: GoogleSheetLink,
    handovers: readonly Handover[],
    db: EntityManager,
  ): Promise<void> {
    return this.audit.record(
      {
        tenantId: actor.tenantId,
        userId: actor.id,
        action: AuditAction.Assign,
        entity: 'google_sheet',
        meta: {
          kind: link.kind,
          title: link.title,
          count: handovers.length,
          handovers,
        },
      },
      db,
    );
  }
}

const conflict = (code: ErrorCode) =>
  new ApiException(HttpStatus.CONFLICT, code);
