import type {
  LeadDetailService,
  ListLeadsQueryDto,
} from '../../leads/leads.api.js';
import {
  agentToken,
  ageOf,
  compact,
  freeText,
  idOf,
  notFoundText,
  when,
} from './crm-format.rules.js';
import type { CrmToolContext } from './crm-tools.tool.js';

/** AI-4: at most 40 rows in a list, the most urgent first. */
const LIST_SIZE = 40;

/** get_lead: the lead behind a token; "not found" when unseen (AI-5) or unknown (AI-24). */
export async function getLead(
  ctx: CrmToolContext,
  token: string,
): Promise<string> {
  const id = idOf(ctx.names, token, 'L');
  return (id && (await leadData(ctx, id))) ?? notFoundText(token);
}

/** The lead as the AI reads it, or null when the user does not see it (AI-5). */
export async function leadData(
  ctx: CrmToolContext,
  id: string,
): Promise<string | null> {
  if (!(await ctx.services.gate.leads([id])).has(id)) return null;
  let detail: Awaited<ReturnType<LeadDetailService['detail']>>;
  try {
    detail = await ctx.services.leadDetails.detail(ctx.actor, id, {
      markSeen: false,
    });
  } catch {
    return null;
  }
  const { lead } = detail;
  const self = ctx.names.tokenFor('L', lead.id, lead.fullName);
  const userToken = (userId: string | null) =>
    userId
      ? ctx.names.tokenFor(
          'A',
          `user:${userId}`,
          detail.userNames[userId] ?? userId,
        )
      : null;
  ctx.reads.push({ entity: 'lead', id: lead.id });
  return JSON.stringify(
    compact({
      lead: self,
      stage: lead.stage,
      interest: lead.interest,
      careStatus: lead.careStatus,
      overdue: lead.overdue || null,
      isNew: lead.isNew || null,
      source: lead.source,
      campaign: detail.campaign?.name ?? null,
      leadDate: lead.leadDate,
      gender: lead.gender,
      age: lead.age ?? ageOf(lead.dob, ctx.today),
      province: lead.provinceName ?? lead.province,
      product: lead.productName ?? lead.productInterest,
      productSecondary: lead.productSecondary,
      valueVnd: lead.valueVnd,
      description: freeText(ctx.names, lead.description),
      handlingNote: freeText(ctx.names, lead.handlingNote),
      extraInfo: freeText(ctx.names, lead.extraInfo),
      assignee: detail.assignee
        ? agentToken(ctx.names, detail.assignee.agentCode, detail.assignee.name)
        : null,
      assignedAt: when(lead.assignedAt),
      firstContactAt: when(lead.firstContactAt),
      lastContactAt: when(lead.lastContactAt),
      nextActionAt: when(lead.nextActionAt),
      policy: lead.policyNo
        ? ctx.names.tokenFor('P', lead.policyNo, lead.policyNo)
        : null,
      // Notes reach the AI only when the asker reads them on screen (decided 29/11/2026)
      notes: detail.interactions.slice(-20).map((item) =>
        compact({
          at: when(item.occurredAt),
          type: item.type,
          outcome: item.outcome,
          note: freeText(ctx.names, item.note),
        }),
      ),
      comments: detail.comments.slice(-10).map((item) =>
        compact({
          at: when(item.createdAt),
          by: userToken(item.authorUserId),
          text: freeText(ctx.names, item.body),
        }),
      ),
      openTasks: detail.tasks
        .filter((task) => task.status === 'OPEN')
        .map((task) =>
          compact({
            title: freeText(ctx.names, task.title),
            due: when(task.dueAt),
          }),
        ),
    }),
  );
}

/** list_leads: open leads the user sees, most urgent first (AI-4). */
export async function listLeads(
  ctx: CrmToolContext,
  view: 'all' | 'overdue' | 'new' | 'high_potential' | 'low_potential',
): Promise<string> {
  const query = {
    page: 1,
    pageSize: LIST_SIZE,
    ...(view === 'overdue' ? { overdue: '1' } : {}),
    ...(view === 'new' ? { isNew: '1' } : {}),
    // Decided 20/12/2026 (owner): the two levels of care, each on its own
    ...(view === 'high_potential' ? { care: 'HIGH_POTENTIAL' } : {}),
    ...(view === 'low_potential' ? { care: 'LOW_POTENTIAL' } : {}),
  } as ListLeadsQueryDto;
  const page = await ctx.services.leadList.list(ctx.actor, query);
  const allowed = await ctx.services.gate.leads(
    page.items.map((row) => row.id),
  );
  const rows = page.items.filter((row) => allowed.has(row.id));
  ctx.reads.push({
    entity: 'lead',
    id: null,
    meta: { list: view, count: rows.length },
  });
  return JSON.stringify({
    total: rows.length < page.items.length ? rows.length : page.total,
    leads: rows.map((row) =>
      compact({
        lead: ctx.names.tokenFor('L', row.id, row.fullName),
        stage: row.stage,
        interest: row.interest,
        careStatus: row.careStatus,
        source: row.source,
        leadDate: row.leadDate,
        assignee: agentToken(ctx.names, row.assignedAgentCode, row.agentName),
        lastContactAt: when(row.lastContactAt),
        nextActionAt: when(row.nextActionAt),
        overdue: row.overdue || null,
        isNew: row.isNew || null,
      }),
    ),
  });
}
