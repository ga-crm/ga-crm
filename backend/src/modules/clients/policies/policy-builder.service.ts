import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { normalizeName } from '../../../common/normalize.js';
import type { Actor } from '../../../common/rbac.js';
import { ProductsService } from '../../products/products.api.js';
import type { PolicyClient, PolicyProduct } from '../shared/client.entities.js';
import { buildProductLines } from '../shared/client.rules.js';
import type {
  Fields,
  ProductLineInput,
  ProductRef,
} from '../shared/client.rules.js';
import type { PolicyFieldsDto } from './policy.dto.js';

const POLICY_FIELDS = [
  'status',
  'effectiveDate',
  'maturityDate',
  'premiumFrequency',
  'basePremiumVnd',
  'premiumDueDate',
  'plannedPremiumVnd',
  'unpaidPremiumVnd',
  'aplDebtVnd',
  'hasBeneficiary',
  'contactAddress',
  'sumAssuredVnd',
  'graceEndDate',
  'advancePremiumVnd',
  'totalPaidPremiumVnd',
  'basicPremiumVnd',
  'topUpPremiumVnd',
] as const;

/** POL-2 + POL-3: a policy entered by hand, from the form to the values that are stored. */
@Injectable()
export class PolicyBuilderService {
  constructor(private readonly products: ProductsService) {}

  /**
   * PRD-2 as decided on 25/11/2026: every product a request names, from the shared catalogue and
   * shown (TENANT-5). A code already on the policy may stay even when the catalogue no longer shows
   * it, so editing an older policy never fails on its own lines.
   */
  private async productsFor(
    lines: readonly ProductLineInput[],
    db: EntityManager,
    existing: readonly PolicyProduct[] = [],
  ): Promise<Map<string, ProductRef>> {
    const kept = new Map(existing.map((line) => [line.productCode, line]));
    const found = await this.products.usable(
      db,
      lines.map((line, index) => ({
        code: line.productCode,
        path: `products.${index}.productCode`,
      })),
      new Set(existing.flatMap((line) => line.productCode ?? [])),
    );
    return new Map(
      lines.map((line): [string, ProductRef] => {
        const product = found.get(line.productCode);
        const old = kept.get(line.productCode);
        return [
          line.productCode,
          {
            productCode: line.productCode,
            productName:
              product?.productName ?? old?.productName ?? line.productCode,
            productRole: product?.productRole ?? old?.productRole ?? 'Chính',
            ...(old?.programCode && { programCode: old.programCode }),
          },
        ];
      }),
    );
  }

  /**
   * POL-2 + POL-3: the fields, PO / LI links and lines of a policy entered by hand. `holder` is the
   * client who pays (the client on screen when the policy is added); `current` is the main insured
   * already on the policy, kept when the form still names them.
   */
  async buildPolicy(
    actor: Actor,
    holder: { id: string; name: string } | null,
    dto: PolicyFieldsDto,
    agentCode: string,
    db: EntityManager,
    current?: { id: string | null; name: string } | null,
    existing: readonly PolicyProduct[] = [],
  ) {
    const insured = this.insuredOf(holder, dto, current);
    const products = await this.productsFor(dto.products ?? [], db, existing);
    const lines = buildProductLines({
      lines: dto.products ?? [],
      products,
      mainInsured: {
        clientId: insured?.id ?? undefined,
        name: insured?.name ?? '',
      },
    });
    if ('repeated' in lines)
      throw new ApiException(HttpStatus.CONFLICT, ErrorCode.ProgramRepeated, {
        issues: [
          {
            path: `products.${lines.repeated}.productCode`,
            message: ErrorCode.ProgramRepeated,
          },
        ],
      });
    const fields: Fields = {};
    for (const field of POLICY_FIELDS)
      if (dto[field] !== undefined) fields[field] = dto[field];
    return {
      fields: {
        ...fields,
        ...(holder && {
          holderClientId: holder.id,
          holderName: holder.name,
          holderNameNorm: normalizeName(holder.name),
        }),
        insuredClientId: insured?.id ?? null,
        insuredName: insured?.name ?? null,
        insuredNameNorm: insured ? normalizeName(insured.name) : null,
      },
      clients: [
        ...(holder
          ? [{ clientId: holder.id, role: 'PO', source: 'POLICY' }]
          : []),
        ...(insured?.id
          ? [{ clientId: insured.id, role: 'LI', source: 'POLICY' }]
          : []),
      ] as PolicyClient[],
      products: lines.products,
      agentCode,
    };
  }

  /**
   * POL-2: blank, or the holder's own name, means the holder is also the main insured. The insured
   * already on the policy stays when the form keeps their name; any other name is a person known
   * only by that name (PRD-3), never another client: naming someone else's client would make the
   * serving agent its owner (CUS-4, CUS-6).
   */
  private insuredOf(
    holder: { id: string; name: string } | null,
    dto: PolicyFieldsDto,
    current?: { id: string | null; name: string } | null,
  ): { id: string | null; name: string } | null {
    const name = dto.insuredName?.trim();
    const same = (other?: string | null) =>
      !!other && normalizeName(other) === normalizeName(name ?? '');
    if (holder && (!name || same(holder.name))) return holder;
    if (current && (!name || same(current.name))) return current;
    return name ? { id: null, name } : null;
  }
}
