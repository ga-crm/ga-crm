import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { normalizeName } from '../../../common/normalize.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import type { LeadOption, LeadOptionKind } from '../shared/lead.entities.js';
import {
  DEFAULT_SOURCES,
  DEFAULTS,
  type DefaultOption,
  SOURCE_LABEL_MAX,
} from './lead-options.constants.js';
import {
  catalogue,
  findOption,
  insertOptionsOnce,
  isShown,
  labelNorms,
  lastSortOrder,
  saveOptions,
  sourceOptions,
  usedSources,
} from './lead-options.queries.js';

/**
 * Section 5.3: the GA's lead catalogue as the rest of the CRM reads it: the lists, whether a value
 * may be used, and the source a typed or imported label stands for.
 */
@Injectable()
export class LeadOptionsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly audit: AuditService,
  ) {}

  /**
   * OPT-9: everyone in the GA reads the catalogue. A GA without one gets the defaults first, with
   * the sources its leads already use (OPT-2) and the two every GA has (DEFAULT_SOURCES), so existing GAs need no separate migration.
   */
  list(scope: Scope, outer?: EntityManager): Promise<LeadOption[]> {
    return this.tenantDb.run(
      scope,
      async (db) => {
        const find = () => catalogue(db, scope);
        const items = await find();
        if (items.some((item) => item.builtIn)) return items;
        await this.ensureDefaults(scope, db);
        return find();
      },
      outer,
    );
  }

  /** TENANT-2 + OPT-2. Idempotent, so concurrent first reads cannot duplicate anything. */
  async ensureDefaults(scope: Scope, db: EntityManager): Promise<void> {
    const sources = await usedSources(db, scope);
    const defaults = new Set<string>(DEFAULT_SOURCES);
    const rows: (DefaultOption & {
      kind: LeadOptionKind;
      builtIn: boolean;
      sortOrder: number;
      isDefault?: boolean;
    })[] = [
      ...(['interest', 'care_status'] as const).flatMap((kind) =>
        DEFAULTS[kind].map((item, index) => ({
          kind,
          ...item,
          builtIn: true,
          sortOrder: index + 1,
        })),
      ),
      // What leads already use comes first, so a near-duplicate keeps the spelling they store
      ...[
        ...[...new Set(sources.filter(Boolean))].sort((a, b) =>
          a.localeCompare(b),
        ),
        ...DEFAULT_SOURCES,
      ].map((label, index) => ({
        kind: 'source' as const,
        code: label,
        label,
        builtIn: false,
        sortOrder: index + 1,
        // Decided 10/12/2026: the two every GA has are default sources
        isDefault: defaults.has(label),
      })),
    ];
    const seen = new Set<string>();
    const values = rows
      .filter((row) => {
        // Two sources that differ only in case or marks become one value
        const key = `${row.kind}:${normalizeName(row.label)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((row) => ({
        tenantId: scope.tenantId,
        kind: row.kind,
        code: row.code,
        label: row.label,
        labelNorm: normalizeName(row.label),
        isOpportunity: row.isOpportunity ?? false,
        isFinal: row.isFinal ?? false,
        active: true,
        sortOrder: row.sortOrder,
        builtIn: row.builtIn,
        isDefault: row.isDefault ?? false,
      }));
    // Another request may create the same values at the same moment
    await insertOptionsOnce(db, values);
  }

  /**
   * OPT-8 + LEAD-15: a value set by hand must be in the catalogue and shown; the value a lead
   * already carries stays valid even once hidden, so editing another field never fails on it.
   */
  async assertUsable(
    scope: Scope,
    kind: 'interest' | 'care_status' | 'lost_reason',
    code: string,
    current: string | null | undefined,
    db?: EntityManager,
  ): Promise<void> {
    if (code === current) return;
    await this.tenantDb.run(
      scope,
      async (tx) => {
        await this.list(scope, tx);
        const found = await isShown(tx, scope, kind, code);
        if (!found)
          throw new ApiException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.UnknownOption,
          );
      },
      db,
    );
  }

  /** LEAD-14: whether the interest a lead carries locks it for agents. */
  async isFinalInterest(
    scope: Scope,
    code: string | null | undefined,
    db?: EntityManager,
  ): Promise<boolean> {
    if (!code) return false;
    return this.tenantDb.run(
      scope,
      async (tx) => {
        await this.list(scope, tx);
        const option = await findOption(tx, {
          tenantId: scope.tenantId,
          kind: 'interest',
          code,
        });
        return !!option?.isFinal;
      },
      db,
    );
  }

  /**
   * The source to store for a label chosen by hand. A known source keeps its code (found by label
   * or code, OPT-3); a hidden one is refused (OPT-8). Decided 29/11/2026, replacing OPT-13 of
   * 24/11/2026: a lead form only picks from the list, and only the GA director adds sources (on
   * "Nguồn gốc lead", PERM-3), so a label the GA does not have is refused too. Files and the
   * public form still bring new sources (IMP-25, CMP-4).
   */
  async resolveSource(
    scope: Scope,
    actor: Actor,
    label: string,
    db: EntityManager,
  ): Promise<string> {
    const [code] = await this.registerSources(
      scope,
      actor.id,
      [label],
      db,
      true,
      false,
    );
    return code;
  }

  /**
   * IMP-25: sources from a file. Each label maps to the catalogue value with the same label (any
   * case or marks); labels the GA does not have yet are added. Returns codes in the same order.
   */
  async registerSources(
    scope: Scope,
    userId: string | null,
    labels: readonly string[],
    db: EntityManager,
    refuseHidden = false,
    addNew = true,
  ): Promise<string[]> {
    await this.list(scope, db);
    const known = await sourceOptions(db, scope);
    // By label first; a renamed source is still found by its code (OPT-3: renaming keeps the code)
    // Decided 10/12/2026: a source moved into another one is read as that one
    const byCode = new Map(known.map((item) => [item.code, item]));
    const target = (item: LeadOption) =>
      (item.mergedInto && byCode.get(item.mergedInto)) || item;
    const byNorm = new Map(
      [
        ...known.map((item) => [normalizeName(item.code), item] as const),
        ...known.map((item) => [item.labelNorm, item] as const),
      ].map(([norm, item]) => {
        const kept = target(item);
        return [norm, { code: kept.code, active: kept.active }];
      }),
    );
    let sortOrder = Math.max(0, ...known.map((item) => item.sortOrder));
    const added: Partial<LeadOption>[] = [];
    const codes = labels.map((raw) => {
      const label = raw.trim();
      const norm = normalizeName(label);
      const existing = byNorm.get(norm);
      if (existing) {
        if (refuseHidden && !existing.active)
          throw new ApiException(
            HttpStatus.BAD_REQUEST,
            ErrorCode.UnknownOption,
          );
        return existing.code;
      }
      if (!addNew)
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.UnknownOption);
      // OPT-3: a value added by hand is a catalogue label; files keep whatever they carry (IMP-25)
      if (refuseHidden && label.length > SOURCE_LABEL_MAX)
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput, {
          issues: [
            {
              path: 'source',
              message: `source must be shorter than or equal to ${SOURCE_LABEL_MAX} characters`,
            },
          ],
        });
      byNorm.set(norm, { code: label, active: true });
      added.push({
        tenantId: scope.tenantId,
        kind: 'source',
        code: label,
        label,
        labelNorm: norm,
        isOpportunity: false,
        isFinal: false,
        active: true,
        sortOrder: ++sortOrder,
        builtIn: false,
      });
      return label;
    });
    if (added.length > 0) {
      const created = await saveOptions(db, added);
      for (const option of created)
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId,
            action: AuditAction.Create,
            entity: 'lead_option',
            entityId: option.id,
            meta: { kind: 'source', code: option.code, label: option.label },
          },
          db,
        );
    }
    return codes;
  }

  /**
   * Decided 03/12/2026: the phone sources ("NGUỒN SĐT") a file carries join the GA's list, so the
   * lead form and the list filter offer them. The lead keeps the text as written; a label the GA
   * already has (any case or marks) is not added twice.
   */
  async registerPhoneSources(
    scope: Scope,
    userId: string | null,
    labels: readonly string[],
    db: EntityManager,
  ): Promise<void> {
    const known = new Set(await labelNorms(db, scope, 'phone_source'));
    let sortOrder = (await lastSortOrder(db, scope, 'phone_source')) ?? 0;
    const added: Partial<LeadOption>[] = [];
    for (const raw of labels) {
      const label = raw.trim();
      const norm = normalizeName(label);
      if (!label || known.has(norm)) continue;
      known.add(norm);
      added.push({
        tenantId: scope.tenantId,
        kind: 'phone_source',
        code: label,
        label,
        labelNorm: norm,
        isOpportunity: false,
        isFinal: false,
        active: true,
        sortOrder: ++sortOrder,
        builtIn: false,
      });
    }
    if (added.length === 0) return;
    for (const option of await saveOptions(db, added))
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId,
          action: AuditAction.Create,
          entity: 'lead_option',
          entityId: option.id,
          meta: {
            kind: 'phone_source',
            code: option.code,
            label: option.label,
          },
        },
        db,
      );
  }

  /** IMP-25 + OPT-10: the active interest and care labels a GA writes in its files, by code. */
  async importLabels(scope: Scope): Promise<{
    interest: Map<string, string>;
    care_status: Map<string, string>;
    hidden: { interest: Set<string>; care_status: Set<string> };
  }> {
    const items = await this.list(scope);
    const lists = {
      interest: new Map<string, string>(),
      care_status: new Map<string, string>(),
      hidden: {
        interest: new Set<string>(),
        care_status: new Set<string>(),
      },
    };
    for (const item of items) {
      // Only interest and care status are matched by label in files
      if (item.kind !== 'interest' && item.kind !== 'care_status') continue;
      if (item.active) lists[item.kind].set(item.labelNorm, item.code);
      else lists.hidden[item.kind].add(item.code);
    }
    return lists;
  }
}
