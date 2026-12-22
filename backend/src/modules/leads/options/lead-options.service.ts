import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { normalizeName } from '../../../common/normalize.js';
import type { Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import type { LeadOption, LeadOptionKind } from '../shared/lead.entities.js';
import {
  DEFAULT_SOURCES,
  DEFAULTS,
  type DefaultOption,
  UNDETERMINED_SOURCE,
} from './lead-options.constants.js';
import {
  catalogue,
  findOption,
  insertOptionsOnce,
  isShown,
  lastSortOrder,
  usedSources,
} from './lead-options.queries.js';
import { shownByLabel, type TextKind } from './lead-options.rules.js';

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
        active: !('hidden' in row && row.hidden),
        sortOrder: row.sortOrder,
        builtIn: row.builtIn,
        isDefault: row.isDefault ?? false,
        careEveryDays: row.careEveryDays ?? null,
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
    kind: 'interest' | 'care_status',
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

  /**
   * The source to store for a label chosen by hand. A known source keeps its code (found by label
   * or code, OPT-3); one the GA does not have, or has hidden (OPT-8), is refused. Decided
   * 22/12/2026 (owner), for every list of the GA: only the GA director and Admin add values, on
   * "Danh mục" and "Nguồn gốc lead" (PERM-3); a form, a file or a public form never does.
   */
  async resolveSource(
    scope: Scope,
    label: string,
    db: EntityManager,
  ): Promise<string> {
    const found = await this.matchLabels(scope, 'source', [label], db);
    return this.required(found.get(label), 'source');
  }

  /**
   * The source and phone source an edit names, as the lists have them; the ones it leaves out stay
   * out. The phone source the lead already carries stays valid (OPT-8), and null clears it.
   */
  async resolveOrigins(
    scope: Scope,
    dto: { source?: string; phoneSource?: string | null },
    lead: { phoneSource: string | null },
    db: EntityManager,
  ): Promise<{ source?: string; phoneSource?: string | null }> {
    const { source, phoneSource } = dto;
    const kept = !phoneSource?.trim() || phoneSource === lead.phoneSource;
    const found =
      phoneSource && !kept
        ? await this.matchLabels(scope, 'phone_source', [phoneSource], db)
        : undefined;
    return {
      ...(source !== undefined && {
        source: await this.resolveSource(scope, source, db),
      }),
      ...(phoneSource !== undefined && {
        phoneSource: kept
          ? phoneSource?.trim() || null
          : this.required(found?.get(phoneSource!), 'phoneSource'),
      }),
    };
  }

  private required(code: string | undefined, path: string): string {
    if (code !== undefined) return code;
    throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.UnknownOption, {
      issues: [{ path, message: `${path} is not in the GA's list` }],
    });
  }

  /**
   * IMP-25, changed 22/12/2026 (owner): the shown value each label stands for, in any case or
   * marks. A label the GA does not list, or has hidden, is left out and never added.
   */
  async matchLabels(
    scope: Scope,
    kind: TextKind,
    labels: readonly string[],
    db: EntityManager,
  ): Promise<Map<string, string>> {
    const known = shownByLabel(await this.list(scope, db), kind);
    return new Map(
      labels.flatMap((label) => {
        const code = known.get(normalizeName(label));
        return code === undefined ? [] : [[label, code] as const];
      }),
    );
  }

  /**
   * The source of a lead the system makes (a public form's channel, a relative of a client): the
   * GA's value with that name, or "Chưa xác định".
   */
  async sourceOrUndetermined(
    scope: Scope,
    userId: string | null,
    label: string | null | undefined,
    db: EntityManager,
  ): Promise<string> {
    const found = label
      ? await this.matchLabels(scope, 'source', [label], db)
      : undefined;
    return (
      found?.get(label!) ?? (await this.undeterminedSource(scope, userId, db))
    );
  }

  /**
   * Decided 22/12/2026 (owner): a lead always carries a source, so one that came without a listed
   * value carries the system's "Chưa xác định". A GA gets that value the first time it is needed.
   */
  async undeterminedSource(
    scope: Scope,
    userId: string | null,
    db: EntityManager,
  ): Promise<string> {
    const norm = normalizeName(UNDETERMINED_SOURCE);
    const find = async () => {
      const sources = (await this.list(scope, db)).filter(
        (item) => item.kind === 'source',
      );
      const found =
        sources.find((item) => item.code === UNDETERMINED_SOURCE) ??
        sources.find((item) => item.labelNorm === norm);
      return found && (found.mergedInto ?? found.code);
    };
    const known = await find();
    if (known !== undefined) return known;
    await insertOptionsOnce(db, [
      {
        tenantId: scope.tenantId,
        kind: 'source',
        code: UNDETERMINED_SOURCE,
        label: UNDETERMINED_SOURCE,
        labelNorm: norm,
        active: true,
        sortOrder: ((await lastSortOrder(db, scope, 'source')) ?? 0) + 1,
        builtIn: true,
        isDefault: true,
      },
    ]);
    const added = await findOption(db, {
      tenantId: scope.tenantId,
      kind: 'source',
      code: UNDETERMINED_SOURCE,
    });
    // OPT-12
    if (added)
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId,
          action: AuditAction.Create,
          entity: 'lead_option',
          entityId: added.id,
          meta: { kind: 'source', code: added.code, label: added.label },
        },
        db,
      );
    return UNDETERMINED_SOURCE;
  }

  /**
   * IMP-25 + OPT-10: the shown values a GA writes in its files, by label: interest and care status,
   * and since 22/12/2026 its sources and phone sources.
   */
  async importLabels(scope: Scope): Promise<{
    interest: Map<string, string>;
    care_status: Map<string, string>;
    source: Map<string, string>;
    phone_source: Map<string, string>;
    hidden: { interest: Set<string>; care_status: Set<string> };
  }> {
    const items = await this.list(scope);
    const lists = {
      interest: new Map<string, string>(),
      care_status: new Map<string, string>(),
      source: shownByLabel(items, 'source'),
      phone_source: shownByLabel(items, 'phone_source'),
      hidden: {
        interest: new Set<string>(),
        care_status: new Set<string>(),
      },
    };
    for (const item of items) {
      if (item.kind !== 'interest' && item.kind !== 'care_status') continue;
      if (item.active) lists[item.kind].set(item.labelNorm, item.code);
      else lists.hidden[item.kind].add(item.code);
    }
    return lists;
  }
}
