import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { normalizeName } from '../../../common/normalize.js';
import type { Actor } from '../../../common/rbac.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import type { Product } from '../shared/product.entities.js';
import { productMatcher } from './product-match.rules.js';
import type { ProductMatcher } from './product-match.rules.js';
import type { ProductRowDto, SaveProductsDto } from './products.dto.js';
import {
  allProducts,
  insertProduct,
  productsByCode,
  shownProducts,
  updateProduct,
} from './products.queries.js';

/** The columns a row of the file or form writes. */
const FIELDS = [
  'productName',
  'productRole',
  'productType',
  'category',
  'minEntryAge',
  'maxEntryAge',
  'maxCoverAge',
  'gender',
  'waitingPeriod',
  'keyBenefits',
  'fitRule',
  'triggerEvent',
  'ruleStatus',
] as const;

/** Product lines of a GA's policies that got their code from the catalogue. */
export interface LinkedLines {
  tenantId: string;
  lines: number;
}
/** Links the stored lines of every GA to the catalogue, in the transaction that changed it. */
type LineLinker = (
  db: EntityManager,
  match: ProductMatcher,
) => Promise<LinkedLines[]>;

/**
 * TENANT-5 (decided 25/11/2026): the DLVN product catalogue shared by every GA. The Platform Admin
 * writes it through the platform connection; GA code reads it in its own transaction (the table
 * lets every tenant SELECT), through the helpers below that take the caller's `db`.
 */
@Injectable()
export class ProductsService {
  private linkLines?: LineLinker;

  constructor(
    private readonly platformDb: PlatformDb,
    private readonly audit: AuditService,
  ) {}

  /**
   * Policies belong to the clients module, which depends on this one; it registers here at start-up
   * rather than being imported (docs/kien-truc-backend.md, section 6.2).
   */
  onCatalogueSaved(linker: LineLinker): void {
    this.linkLines = linker;
  }

  /** Platform console: every product, hidden ones too. */
  listAll(): Promise<Product[]> {
    return this.platformDb.run('platform-console', (db) => allProducts(db));
  }

  /**
   * TENANT-5: upsert by product code; one audit entry per call. `linked` is how many product lines
   * of the actor's own GA got their code from it (every GA's for the Platform Admin).
   */
  async save(
    actor: Actor,
    dto: SaveProductsDto,
  ): Promise<{ inserted: number; updated: number; linked: number }> {
    const codes = dto.rows.map((row) => row.productCode);
    if (new Set(codes).size !== codes.length)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput, {
        issues: [{ path: 'rows', message: 'duplicate product_code' }],
      });
    return this.platformDb.run('platform-console', async (db) => {
      const known = new Set(
        (await productsByCode(db, codes)).map((product) => product.productCode),
      );
      const now = new Date();
      const values = (row: ProductRowDto) => ({
        ...Object.fromEntries(
          FIELDS.filter((field) => row[field] !== undefined).map((field) => [
            field,
            row[field],
          ]),
        ),
        nameNorm: normalizeName(row.productName),
        updatedAt: now,
        updatedBy: actor.id,
      });
      for (const row of dto.rows) {
        if (known.has(row.productCode))
          await updateProduct(db, row.productCode, values(row));
        else
          await insertProduct(db, {
            productCode: row.productCode,
            active: true,
            ruleStatus: 'DRAFT',
            createdAt: now,
            ...values(row),
          });
      }
      const inserted = codes.filter((code) => !known.has(code)).length;
      const updated = codes.length - inserted;
      await this.audit.record(
        {
          // A GA director's change also shows in their GA's audit log
          tenantId: actor.tenantId ?? null,
          userId: actor.id,
          action: dto.fromFile
            ? AuditAction.Import
            : inserted
              ? AuditAction.Create
              : AuditAction.Update,
          entity: 'products',
          ...(codes.length === 1 && !dto.fromFile && { entityId: codes[0] }),
          meta: { inserted, updated, ...(codes.length <= 20 && { codes }) },
        },
        db,
      );
      return { inserted, updated, linked: await this.link(actor, db) };
    });
  }

  /**
   * Decided 09/12/2026 (owner): customers' products get the catalogue's codes as soon as it has them,
   * without sending the product file again. Each GA's log says so; another GA's never names the
   * person who did it (TEN-3).
   */
  private async link(actor: Actor, db: EntityManager): Promise<number> {
    const linked = this.linkLines
      ? await this.linkLines(db, await this.matcher(db))
      : [];
    const own = (item: LinkedLines) => item.tenantId === actor.tenantId;
    for (const item of linked)
      await this.audit.record(
        {
          tenantId: item.tenantId,
          ...((own(item) || !actor.tenantId) && { userId: actor.id }),
          action: AuditAction.Update,
          entity: 'policy_product',
          meta: { linked: item.lines },
        },
        db,
      );
    return linked
      .filter((item) => !actor.tenantId || own(item))
      .reduce((sum, item) => sum + item.lines, 0);
  }

  /** Hide or show a product. */
  async setActive(actor: Actor, code: string, active: boolean): Promise<void> {
    await this.platformDb.run('platform-console', async (db) => {
      const affected = await updateProduct(db, code, {
        active,
        updatedAt: new Date(),
        updatedBy: actor.id,
      });
      if (!affected) throw notFound();
      await this.audit.record(
        {
          // A GA director's change also shows in their GA's audit log
          tenantId: actor.tenantId ?? null,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'products',
          entityId: code,
          meta: { active },
        },
        db,
      );
    });
  }

  // ---- Reads inside a GA's transaction ------------------------------------------------------

  /** The products shown to GA users, by name. */
  shown(db: EntityManager): Promise<Product[]> {
    return shownProducts(db);
  }

  /** The products with these codes, hidden ones too (to name what stored data carries). */
  async byCode(
    db: EntityManager,
    codes: readonly string[],
  ): Promise<Map<string, Product>> {
    const wanted = [...new Set(codes.filter(Boolean))];
    if (wanted.length === 0) return new Map();
    const found = await productsByCode(db, wanted);
    return new Map(found.map((product) => [product.productCode, product]));
  }

  /**
   * The shown products a request names, or `400 unknown_product` pointing at the first missing
   * one. `keep` are codes already stored on the record, accepted even when no longer shown.
   */
  async usable(
    db: EntityManager,
    codes: readonly { code: string; path: string }[],
    keep: ReadonlySet<string> = new Set(),
  ): Promise<Map<string, Product>> {
    const found = await this.byCode(
      db,
      codes.map((item) => item.code),
    );
    const missing = codes.find(
      (item) =>
        !keep.has(item.code) && !(found.get(item.code)?.active ?? false),
    );
    if (missing)
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.UnknownProduct, {
        issues: [{ path: missing.path, message: ErrorCode.UnknownProduct }],
      });
    return found;
  }

  /** The code of a product the insurer's files name by type and name; shown products only. */
  async matcher(db: EntityManager): Promise<ProductMatcher> {
    return productMatcher(await this.shown(db));
  }

  /** 13_Leads: the product a cell names, by code or by name (no marks, any case). */
  async matchText(
    db: EntityManager,
    texts: readonly string[],
  ): Promise<Map<string, string>> {
    const products = await this.shown(db);
    const byCode = new Map(
      products.map((product) => [
        normalizeName(product.productCode),
        product.productCode,
      ]),
    );
    const byName = productMatcher(products);
    const result = new Map<string, string>();
    for (const text of texts) {
      const code =
        byCode.get(normalizeName(text)) ?? byName({ productName: text });
      if (code) result.set(text, code);
    }
    return result;
  }
}
