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
  moveSource,
  optionInUse,
  sourceCounts,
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
          // Decided 10/12/2026: a source added in the catalogue is a default source
          isDefault: dto.kind === 'source',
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
          isDefault: kind === 'source',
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
        // Decided 22/12/2026 (owner): a cadence belongs to a care result only
        if (option.kind === 'care_status' && dto.careEveryDays !== undefined)
          option.careEveryDays = dto.careEveryDays;
        await updateOption(db, option.id, {
          label: option.label,
          labelNorm: option.labelNorm,
          isOpportunity: option.isOpportunity,
          isFinal: option.isFinal,
          active: option.active,
          sortOrder: option.sortOrder,
          icon: option.icon,
          careEveryDays: option.careEveryDays,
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

  /** Decided 10/12/2026: lead counts by source, for the director's review of file sources. */
  async sourceCounts(scope: Scope): Promise<{ code: string; leads: number }[]> {
    return this.tenantDb.run(scope, (db) => sourceCounts(db, scope));
  }

  /**
   * Decided 10/12/2026 (owner): a source a file added becomes a default source, shown in every
   * picker.
   */
  async makeDefault(
    scope: Scope,
    actor: Actor,
    id: string,
  ): Promise<LeadOption> {
    return this.tenantDb.run(scope, async (db) => {
      const option = await this.sourceById(scope, id, db);
      const before = this.snapshot(option);
      option.isDefault = true;
      option.active = true;
      await updateOption(db, option.id, { isDefault: true, active: true });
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
  }

  /**
   * Decided 10/12/2026 (owner): a source a file added moves into another source. Its leads take
   * that source (each with a history line), and a later file naming it is read as that source
   * (`registerSources`). The value stays, hidden, so old history still shows its name.
   */
  async merge(
    scope: Scope,
    actor: Actor,
    id: string,
    targetId: string,
  ): Promise<{ option: LeadOption; leads: number }> {
    return this.tenantDb.run(scope, async (db) => {
      const option = await this.sourceById(scope, id, db);
      if (option.isDefault)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.SourceIsDefault);
      const target = await this.sourceById(scope, targetId, db);
      if (target.id === option.id)
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
      const leads = await moveSource(
        db,
        scope,
        option.code,
        target.code,
        actor.id,
        new Date(),
      );
      option.mergedInto = target.code;
      option.active = false;
      await updateOption(db, option.id, {
        mergedInto: target.code,
        active: false,
      });
      // AUD-3: the move and every lead it changed, in the same transaction
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'lead_option',
          entityId: option.id,
          meta: {
            kind: 'source',
            code: option.code,
            mergedInto: target.code,
            leads,
          },
        },
        db,
      );
      return { option, leads };
    });
  }

  /** A source the GA can still change: not another kind, not moved already. */
  private async sourceById(
    scope: Scope,
    id: string,
    db: EntityManager,
  ): Promise<LeadOption> {
    const option = await this.getById(scope, id, db);
    if (option.kind !== 'source')
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput);
    if (option.mergedInto)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.SourceMerged);
    return option;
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
      isDefault: option.isDefault,
      careEveryDays: option.careEveryDays,
    };
  }
}
