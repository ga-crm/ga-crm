import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  ApiException,
  ErrorCode,
  forbidden,
  notFound,
} from '../../../common/errors.js';
import { normalizeName } from '../../../common/normalize.js';
import { isId } from '../../../common/pagination.js';
import { Permission, Role } from '../../../common/rbac.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { activeUserIdsWithRoles } from '../../users/users.api.js';
import { ProductsService } from '../catalog/products.service.js';
import { insertProduct, productsByCode } from '../catalog/products.queries.js';
import type { RequestStatus } from '../shared/product-code-request.entities.js';
import type { DecideProductCodeDto } from './product-code-requests.dto.js';
import {
  decideRequest,
  lockRequest,
  requestRows,
  upsertRequests,
} from './product-code-requests.queries.js';
import { requestsFor, roleOfType } from './product-code-requests.rules.js';
import type { ProductCodeSeen } from './product-code-requests.rules.js';
import { requestView } from './product-code-request.view.js';

/**
 * Decided 09/12/2026: "Mã sản phẩm chờ duyệt". An import of the client file never blocks on a
 * product code; codes the shared catalogue lacks, or names differently, wait here for the GA
 * director or Admin (`products.review`). Adding or merging a code writes the shared catalogue, so
 * the first GA to decide also settles the same code for every other GA.
 */
@Injectable()
export class ProductCodeRequestsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly platformDb: PlatformDb,
    private readonly products: ProductsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  private scopeOf(actor: Actor): Scope {
    if (
      !actor.tenantId ||
      !actor.permissions.includes(Permission.ProductsReview)
    )
      throw forbidden();
    return { tenantId: actor.tenantId };
  }

  /**
   * Called by the import's commit, in its transaction. Writes the queue and asks one notification
   * for the GA director and Admin. Returns how many codes of the import wait.
   */
  async recordFromImport(
    scope: Scope,
    uploaderId: string,
    source: { importId: string; fileName: string },
    seen: readonly ProductCodeSeen[],
    db: EntityManager,
  ): Promise<number> {
    if (seen.length === 0) return 0;
    const catalogue = await this.products.byCode(
      db,
      seen.map((item) => item.productCode),
    );
    const drafts = requestsFor(seen, catalogue);
    if (drafts.length === 0) return 0;
    const waiting = await upsertRequests(db, scope, drafts, source, new Date());
    if (waiting > 0) {
      const people = await activeUserIdsWithRoles(
        db,
        scope.tenantId,
        uploaderId,
        [Role.GAD, Role.Admin],
      );
      await this.notifications.notifyLater(
        scope,
        people.map((person) => person.id),
        {
          type: 'PRODUCT_CODES_PENDING',
          data: { count: waiting },
          link: '/product-codes',
        },
        db,
      );
    }
    return waiting;
  }

  async list(actor: Actor, status: RequestStatus = 'PENDING') {
    const scope = this.scopeOf(actor);
    return this.tenantDb.run(scope, async (db) => ({
      items: (await requestRows(db, scope, status)).map(requestView),
    }));
  }

  /** Decided 09/12/2026: add the code, merge it into one the catalogue has, or leave it. */
  async decide(
    actor: Actor,
    id: string,
    dto: DecideProductCodeDto,
  ): Promise<void> {
    const scope = this.scopeOf(actor);
    if (!isId(id)) throw notFound();
    await this.tenantDb.run(scope, async (db) => {
      const request = await lockRequest(db, scope, id);
      if (!request) throw notFound();
      if (request.status !== 'PENDING')
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.RequestDecided);
      if (request.requestType === 'DIFFERENT' && dto.action !== 'SKIP')
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput, {
          issues: [
            {
              path: 'action',
              message: 'only SKIP keeps the catalogue as it is',
            },
          ],
        });

      let mergedInto: string | null = null;
      if (dto.action === 'ADD') await this.addToCatalogue(actor, request, dto);
      if (dto.action === 'MERGE')
        mergedInto = await this.mergeIntoCatalogue(
          actor,
          request,
          dto.mergeInto!,
        );

      const status: RequestStatus =
        dto.action === 'ADD'
          ? 'ADDED'
          : dto.action === 'MERGE'
            ? 'MERGED'
            : 'SKIPPED';
      await decideRequest(db, scope, id, {
        status,
        mergedInto,
        by: actor.id,
        at: new Date(),
      });
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'product_code_request',
          entityId: id,
          meta: {
            code: request.productCode,
            status,
            ...(mergedInto && { mergedInto }),
          },
        },
        db,
      );
    });
  }

  /** A draft of the shared catalogue; nothing changes when another GA added the code first. */
  private async addToCatalogue(
    actor: Actor,
    request: {
      productCode: string;
      productName: string | null;
      productType: string | null;
      productRole: string | null;
    },
    dto: DecideProductCodeDto,
  ): Promise<void> {
    const name = dto.productName ?? request.productName ?? request.productCode;
    const role =
      dto.productRole ??
      (request.productRole === 'Chính' || request.productRole === 'Bổ trợ'
        ? request.productRole
        : (roleOfType(request.productType ?? undefined) ?? 'Bổ trợ'));
    await this.platformDb.run('product-review', async (db) => {
      if ((await productsByCode(db, [request.productCode])).length > 0) return;
      const now = new Date();
      await insertProduct(db, {
        productCode: request.productCode,
        productName: name,
        productRole: role,
        productType: request.productType,
        ruleStatus: 'DRAFT',
        active: true,
        nameNorm: normalizeName(name),
        createdAt: now,
        updatedAt: now,
        updatedBy: actor.id,
      });
      await this.audit.record(
        {
          tenantId: actor.tenantId ?? null,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'products',
          entityId: request.productCode,
          meta: { from: 'product_code_request' },
        },
        db,
      );
    });
  }

  /**
   * The code joins the catalogue hidden, standing for `target` (or what `target` stands for);
   * stored policies keep their code, and the catalogue names them.
   */
  private async mergeIntoCatalogue(
    actor: Actor,
    request: {
      productCode: string;
      productName: string | null;
      productType: string | null;
    },
    target: string,
  ): Promise<string> {
    return this.platformDb.run('product-review', async (db) => {
      const [found] = await productsByCode(db, [target]);
      if (!found || target === request.productCode)
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          ErrorCode.UnknownProduct,
          {
            issues: [{ path: 'mergeInto', message: ErrorCode.UnknownProduct }],
          },
        );
      const root = found.aliasOf ?? found.productCode;
      if ((await productsByCode(db, [request.productCode])).length > 0)
        return root;
      const name = request.productName ?? found.productName;
      const now = new Date();
      await insertProduct(db, {
        productCode: request.productCode,
        productName: name,
        productRole: found.productRole,
        productType: request.productType ?? found.productType,
        category: found.category,
        aliasOf: root,
        ruleStatus: 'DRAFT',
        // Not offered for new leads and policies: the code it stands for is
        active: false,
        nameNorm: normalizeName(name),
        createdAt: now,
        updatedAt: now,
        updatedBy: actor.id,
      });
      await this.audit.record(
        {
          tenantId: actor.tenantId ?? null,
          userId: actor.id,
          action: AuditAction.Create,
          entity: 'products',
          entityId: request.productCode,
          meta: { from: 'product_code_request', aliasOf: root },
        },
        db,
      );
      return root;
    });
  }
}
