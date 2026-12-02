import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { codeFromLabel, normalizeName } from '../../../common/normalize.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { TEXT_CODE_KINDS } from '../shared/lead.entities.js';
import type { LeadOption, LeadOptionKind } from '../shared/lead.entities.js';
import type {
  CreateLeadOptionDto,
  UpdateLeadOptionDto,
} from './lead-options.dto.js';
import {
  deleteOption,
  findOption,
  isDuplicateOption,
  labelNorms,
  lastSortOrder,
  optionInUse,
  saveOption,
  updateOption,
} from './lead-options.queries.js';
import { LeadOptionsService } from './lead-options.service.js';

/** OPT-3 to OPT-5, OPT-12: the GA head edits the lead catalogue (PERM-3). */
@Injectable()
export class LeadOptionsEditorService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
    private readonly options: LeadOptionsService,
  ) {}

  /** OPT-3, OPT-4: GA_HEAD only (PERM-3). */
  async create(
    scope: Scope,
    actor: Actor,
    dto: CreateLeadOptionDto,
  ): Promise<LeadOption> {
    await this.options.list(scope);
    const label = dto.label.trim();
    // OPT-3: sources are written as text in files, so a source's code is its label
    const code = TEXT_CODE_KINDS.includes(dto.kind)
      ? label
      : codeFromLabel(label);
    if (!code)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    const interest = dto.kind === 'interest';
    try {
      return await this.tenantDb.run(scope, async (db) => {
        const last = await lastSortOrder(db, scope, dto.kind);
        const option = await saveOption(db, {
          tenantId: scope.tenantId,
          kind: dto.kind,
          code,
          label,
          labelNorm: normalizeName(label),
          isOpportunity: interest && !!dto.isOpportunity,
          isFinal: interest && !!dto.isFinal,
          active: true,
          sortOrder: (last ?? 0) + 1,
          builtIn: false,
        });
        // OPT-12
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Create,
            entity: 'lead_option',
            entityId: option.id,
            meta: { kind: dto.kind, code, label },
          },
          db,
        );
        return option;
      });
    } catch (error) {
      if (isDuplicateOption(error))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.OptionExists);
      throw error;
    }
  }

  /**
   * Open question D: the GA head adds a whole list at once (pasted or from a file). Labels that are
   * already in the list, or repeated in the input, are skipped (OPT-4 compares them without case or
   * diacritics); the rest are added in the given order, each audited like a single add (OPT-12).
   */
  async createMany(
    scope: Scope,
    actor: Actor,
    kind: LeadOptionKind,
    labels: string[],
  ): Promise<{ created: string[]; skipped: string[] }> {
    await this.options.list(scope);
    return this.tenantDb.run(scope, async (db) => {
      const existing = new Set(await labelNorms(db, scope, kind));
      let sortOrder = (await lastSortOrder(db, scope, kind)) ?? 0;
      const created: string[] = [];
      const skipped: string[] = [];
      for (const raw of labels) {
        const label = raw.trim();
        const labelNorm = normalizeName(label);
        const code = TEXT_CODE_KINDS.includes(kind)
          ? label
          : codeFromLabel(label);
        if (!label || !code || existing.has(labelNorm)) {
          if (label) skipped.push(label);
          continue;
        }
        existing.add(labelNorm);
        const option = await saveOption(db, {
          tenantId: scope.tenantId,
          kind,
          code,
          label,
          labelNorm,
          isOpportunity: false,
          isFinal: false,
          active: true,
          sortOrder: ++sortOrder,
          builtIn: false,
        });
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Create,
            entity: 'lead_option',
            entityId: option.id,
            meta: { kind, code, label, bulk: true },
          },
          db,
        );
        created.push(label);
      }
      return { created, skipped };
    });
  }

  /** OPT-3: renaming changes the label only; the code that leads carry stays. */
  async update(
    scope: Scope,
    actor: Actor,
    id: string,
    dto: UpdateLeadOptionDto,
  ): Promise<LeadOption> {
    try {
      return await this.tenantDb.run(scope, async (db) => {
        const option = await this.getById(scope, id, db);
        const before = this.snapshot(option);
        if (dto.label !== undefined) {
          option.label = dto.label.trim();
          option.labelNorm = normalizeName(option.label);
        }
        if (option.kind === 'interest') {
          if (dto.isOpportunity !== undefined)
            option.isOpportunity = dto.isOpportunity;
          if (dto.isFinal !== undefined) option.isFinal = dto.isFinal;
        }
        if (dto.active !== undefined) option.active = dto.active;
        if (dto.sortOrder !== undefined) option.sortOrder = dto.sortOrder;
        if (dto.icon !== undefined) option.icon = dto.icon;
        await updateOption(db, option.id, {
          label: option.label,
          labelNorm: option.labelNorm,
          isOpportunity: option.isOpportunity,
          isFinal: option.isFinal,
          active: option.active,
          sortOrder: option.sortOrder,
          icon: option.icon,
        });
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Update,
            entity: 'lead_option',
            entityId: option.id,
            meta: { before, after: this.snapshot(option) },
          },
          db,
        );
        return option;
      });
    } catch (error) {
      if (isDuplicateOption(error))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.OptionExists);
      throw error;
    }
  }

  /** OPT-5: only a value the GA added and no lead uses can go; anything else is hidden instead. */
  async remove(scope: Scope, actor: Actor, id: string): Promise<void> {
    await this.tenantDb.run(scope, async (db) => {
      const option = await this.getById(scope, id, db);
      if (option.builtIn)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.OptionBuiltIn);
      if (await optionInUse(db, scope, option))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.OptionInUse);
      await deleteOption(db, scope, option.id);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'lead_option',
          entityId: option.id,
          meta: this.snapshot(option),
        },
        db,
      );
    });
  }

  private async getById(
    scope: Scope,
    id: string,
    db: EntityManager,
  ): Promise<LeadOption> {
    const option = await findOption(db, { id, tenantId: scope.tenantId });
    if (!option) throw notFound(); // TEN-3
    return option;
  }

  private snapshot(option: LeadOption) {
    return {
      kind: option.kind,
      code: option.code,
      label: option.label,
      isOpportunity: option.isOpportunity,
      isFinal: option.isFinal,
      active: option.active,
      sortOrder: option.sortOrder,
      icon: option.icon,
    };
  }
}
