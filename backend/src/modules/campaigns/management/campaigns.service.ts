import { HttpStatus, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, pgError } from '../../../common/errors.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { TenantDb } from '../../../core/tenancy/tenant-db.js';
import { AccessService } from '../../access/access.api.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import {
  campaignHasLeads,
  leadCountsByCampaign,
} from '../../leads/leads.api.js';
import { campaignHasMembers } from '../members/campaign-members.queries.js';
import type { Campaign } from '../shared/campaign.entities.js';
import {
  campaignScope,
  managesCampaigns,
  requireCampaign,
  requireCampaignManage,
  seesAllLeads,
} from '../shared/campaign.access.js';
import {
  deleteCampaign,
  insertCampaign,
  listCampaigns,
  updateCampaign,
} from '../shared/campaign.queries.js';
import {
  activeUsersByName,
  userExists,
  userNames,
} from '../../users/users.api.js';
import type {
  CampaignFieldsDto,
  CreateCampaignDto,
  ListCampaignsQueryDto,
} from './campaign.dto.js';
import { campaignCosts, datesInOrder } from './campaign-stats.rules.js';
import { budgetOf, campaignView } from './campaign.view.js';

/** The optional fields of CMP-1 and CMP-2, as the API names them. */
const OPTIONAL_FIELDS = [
  'channel',
  'startDate',
  'endDate',
  'budgetVnd',
  'ownerUserId',
  'notes',
  'eventAt',
  'location',
] as const;

/** How a field is stored: money as bigint text, an event time as a date. */
const stored = (field: (typeof OPTIONAL_FIELDS)[number], value: unknown) =>
  field === 'budgetVnd'
    ? String(value)
    : field === 'eventAt'
      ? new Date(value as string)
      : value;

/** Chapter 11: campaigns and seminars: the list, and what campaigns.manage changes (CMP-1, CMP-5). */
@Injectable()
export class CampaignsService {
  constructor(
    private readonly tenantDb: TenantDb,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  /** Section 16.9: campaigns with their lead counts, newest first. */
  async list(actor: Actor, query: ListCampaignsQueryDto) {
    const scope = campaignScope(actor);
    return this.tenantDb.run(scope, async (db) => {
      const [items, total] = await listCampaigns(db, scope.tenantId, query);

      // CMP-5: everyone who sees leads filters by campaign; counts follow what they see (LEAD-6)
      const visible = await this.access.leadAgentCodes(actor, db);
      const counts = items.length
        ? await leadCountsByCampaign(
            db,
            scope.tenantId,
            items.map((item) => item.id),
            visible,
          )
        : [];
      const countOf = new Map(counts.map((row) => [row.campaign_id, row]));
      const ownerIds = items.flatMap((item) => item.ownerUserId ?? []);
      const owners = new Map(
        (ownerIds.length > 0
          ? await userNames(db, scope.tenantId, ownerIds)
          : []
        ).map((user) => [user.id, user.name]),
      );
      const showBudget = managesCampaigns(actor) || seesAllLeads(actor);
      return {
        items: items.map((item) => {
          const count = countOf.get(item.id);
          const leads = count?.leads ?? 0;
          return {
            ...campaignView(item, owners, showBudget),
            leads,
            won: count?.won ?? 0,
            costPerLeadVnd: seesAllLeads(actor)
              ? campaignCosts(budgetOf(item), leads, 0).perLeadVnd
              : null,
          };
        }),
        page: query.page,
        pageSize: query.pageSize,
        total,
        canManage: managesCampaigns(actor),
      };
    });
  }

  /** CMP-1: the people a campaign may be given to: active users of the GA. */
  async owners(actor: Actor) {
    requireCampaignManage(actor);
    const scope = campaignScope(actor);
    return this.tenantDb.run(scope, async (db) => ({
      items: await activeUsersByName(db, scope.tenantId),
    }));
  }

  /** CMP-1: dates in order, and an owner from this GA. */
  private async assertFields(
    db: EntityManager,
    scope: Scope,
    fields: {
      startDate?: string | null;
      endDate?: string | null;
      ownerUserId?: string | null;
    },
  ) {
    if (!datesInOrder(fields.startDate, fields.endDate))
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput, {
        issues: [{ path: 'endDate', message: 'before_start' }],
      });
    if (fields.ownerUserId) {
      if (!(await userExists(db, scope.tenantId, fields.ownerUserId)))
        throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.InvalidInput, {
          issues: [{ path: 'ownerUserId', message: 'not_found' }],
        });
    }
  }

  private static duplicateName(error: unknown): boolean {
    const driver = pgError(error);
    return (
      driver?.code === '23505' && driver.constraint === 'campaigns_name_key'
    );
  }

  /** CMP-1 + CMP-5 */
  async create(actor: Actor, dto: CreateCampaignDto): Promise<{ id: string }> {
    requireCampaignManage(actor);
    const scope = campaignScope(actor);
    const now = new Date();
    try {
      return await this.tenantDb.run(scope, async (db) => {
        await this.assertFields(db, scope, dto);
        const values: Partial<Campaign> = {
          tenantId: scope.tenantId,
          name: dto.name,
          type: dto.type,
          status: dto.status ?? 'PLANNED',
          createdAt: now,
          updatedAt: now,
        };
        for (const field of OPTIONAL_FIELDS) {
          const value = dto[field];
          if (value !== undefined && value !== null)
            Object.assign(values, { [field]: stored(field, value) });
        }
        const created = await insertCampaign(db, values);
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Create,
            entity: 'campaign',
            entityId: created.id,
            meta: { name: dto.name, type: dto.type },
          },
          db,
        );
        return { id: created.id };
      });
    } catch (error) {
      if (CampaignsService.duplicateName(error))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CampaignExists);
      throw error;
    }
  }

  /** CMP-1: absent keeps, null clears. Ending a campaign is how it stops (DATA-8). */
  async update(
    actor: Actor,
    id: string,
    dto: CampaignFieldsDto,
  ): Promise<void> {
    requireCampaignManage(actor);
    const scope = campaignScope(actor);
    const now = new Date();
    try {
      await this.tenantDb.run(scope, async (db) => {
        const campaign = await requireCampaign(db, scope, id, { lock: true });
        const set: Partial<Campaign> = { updatedAt: now };
        for (const field of ['name', 'type', 'status'] as const)
          if (dto[field] !== undefined)
            Object.assign(set, { [field]: dto[field] });
        for (const field of OPTIONAL_FIELDS) {
          const value = dto[field];
          if (value === undefined) continue;
          Object.assign(set, {
            [field]: value === null ? null : stored(field, value),
          });
        }
        await this.assertFields(db, scope, {
          startDate:
            dto.startDate === undefined ? campaign.startDate : dto.startDate,
          endDate: dto.endDate === undefined ? campaign.endDate : dto.endDate,
          ownerUserId: dto.ownerUserId ?? null,
        });
        await updateCampaign(db, scope.tenantId, campaign.id, set);
        await this.audit.record(
          {
            tenantId: scope.tenantId,
            userId: actor.id,
            action: AuditAction.Update,
            entity: 'campaign',
            entityId: id,
            meta: { fields: Object.keys(dto) },
          },
          db,
        );
      });
    } catch (error) {
      if (CampaignsService.duplicateName(error))
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CampaignExists);
      throw error;
    }
  }

  /** CMP-5 + DATA-8: only a campaign nothing points to can go; the others end instead. */
  async remove(actor: Actor, id: string): Promise<void> {
    requireCampaignManage(actor);
    const scope = campaignScope(actor);
    await this.tenantDb.run(scope, async (db) => {
      const campaign = await requireCampaign(db, scope, id, { lock: true });
      // Leads in the bin still point to it, so they keep it too
      if (
        (await campaignHasLeads(db, scope.tenantId, campaign.id)) ||
        (await campaignHasMembers(db, scope.tenantId, campaign.id))
      )
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CampaignInUse);
      await deleteCampaign(db, scope.tenantId, campaign.id);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Delete,
          entity: 'campaign',
          entityId: id,
          meta: { name: campaign.name },
        },
        db,
      );
    });
  }
}
