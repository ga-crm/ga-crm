import { tool } from '@langchain/core/tools';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { z } from 'zod';
import { hasClientBook, Role } from '../../common/rbac.js';
import type { Actor } from '../../common/rbac.js';
import type { ClientsService } from '../clients/clients.service.js';
import type { ListClientsQueryDto } from '../clients/clients.dto.js';
import type { LeadsService } from '../leads/leads.service.js';
import type { ListLeadsQueryDto } from '../leads/leads.dto.js';
import type { WorkService } from '../work/work.service.js';
import { Pseudonymizer, stripHealth } from './ai-pseudonymizer.js';

/** AI-4: at most 40 rows in a list, the most urgent first. */
const LIST_SIZE = 40;

export interface AiRead {
  entity: 'lead' | 'client';
  /** Null for a list: one event per list, with how many rows it held. */
  id: string | null;
  meta?: Record<string, unknown>;
}

export interface CrmServices {
  leads: LeadsService;
  clients: ClientsService;
  work: WorkService;
  /**
   * Slice 7b-5, layer 3: which of these records the database lets the assistant read for the
   * asker (`AiDb`). Every record passes it before the model sees anything about it.
   */
  gate: {
    leads(ids: string[]): Promise<Set<string>>;
    clients(ids: string[]): Promise<Set<string>>;
  };
}

/**
 * Decided 30/11/2026 (Q-M9): only the sales roles' assistant reads CRM data; the administrator's
 * helps with the app only.
 */
export const readsCrm = (actor: Pick<Actor, 'roles'>): boolean =>
  [Role.GAD, Role.BM, Role.UM, Role.FC].some((role) =>
    actor.roles.includes(role),
  );

/** Age in whole years in Vietnam time (AI-19: an age, never the birth date). */
export function ageOf(dob: string | null, today: string): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const [year, month, day] = dob.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return ty - year - (tm < month || (tm === month && td < day) ? 1 : 0);
}

const vietnamToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    now,
  );

/** A date or instant as YYYY-MM-DD (HH:mm) in Vietnam time, which the model reads easily. */
function when(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return value;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
}

/** Empty fields left out, so the model reads only what is known. */
const compact = (value: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) =>
        item !== null &&
        item !== undefined &&
        item !== '' &&
        !(Array.isArray(item) && item.length === 0),
    ),
  );

const NOT_FOUND = (token: string) =>
  `Không tìm thấy ${token}. Người dùng không xem được bản ghi này, hoặc token không thuộc cuộc trò chuyện.`;

/**
 * AI-23, AI-24: the assistant's read-only CRM tools for one answer. Each tool calls the same
 * service as the screen with the asker's own Actor (AI-5), so scope and phone masking are the
 * screen's (rule 3); its output is built field by field, with people and policies as tokens
 * (AI-19), never a phone, e-mail, address or birth date. Every read is kept for AI_READ (AI-6).
 */
export class CrmTools {
  readonly reads: AiRead[] = [];
  private readonly today = vietnamToday();

  constructor(
    private readonly actor: Actor,
    private readonly names: Pseudonymizer,
    private readonly services: CrmServices,
  ) {}

  private free(text: string | null | undefined): string | null {
    return text ? this.names.scrub(stripHealth(text)) : null;
  }

  private agentToken(code: string | null, name: string | null | undefined) {
    return code ? this.names.tokenFor('A', `agent:${code}`, name ?? code) : null;
  }

  private idOf(token: string, type: 'L' | 'K'): string | null {
    const key = token.replace(/[[\]\s]/g, '').toUpperCase();
    const entry = this.names.map[key];
    return entry && entry.type === type ? entry.ref : null;
  }

  /** get_lead: the lead behind a token; "not found" when unseen (AI-5) or unknown (AI-24). */
  async lead(token: string): Promise<string> {
    const id = this.idOf(token, 'L');
    return (id && (await this.leadData(id))) ?? NOT_FOUND(token);
  }

  /** The lead as the AI reads it, or null when the user does not see it (AI-5). */
  async leadData(id: string): Promise<string | null> {
    if (!(await this.services.gate.leads([id])).has(id)) return null;
    let detail: Awaited<ReturnType<LeadsService['detail']>>;
    try {
      detail = await this.services.leads.detail(this.actor, id, {
        markSeen: false,
      });
    } catch {
      return null;
    }
    const { lead } = detail;
    const self = this.names.tokenFor('L', lead.id, lead.fullName);
    const userToken = (userId: string | null) =>
      userId
        ? this.names.tokenFor(
            'A',
            `user:${userId}`,
            detail.userNames[userId] ?? userId,
          )
        : null;
    this.reads.push({ entity: 'lead', id: lead.id });
    return JSON.stringify(
      compact({
        lead: self,
        stage: lead.stage,
        interest: lead.interest,
        careStatus: lead.careStatus,
        lostReason: lead.lostReason,
        overdue: lead.overdue || null,
        isNew: lead.isNew || null,
        source: lead.source,
        campaign: detail.campaign?.name ?? null,
        leadDate: lead.leadDate,
        gender: lead.gender,
        age: lead.age ?? ageOf(lead.dob, this.today),
        province: lead.provinceName ?? lead.province,
        product: lead.productName ?? lead.productInterest,
        productSecondary: lead.productSecondary,
        valueVnd: lead.valueVnd,
        progressNote: this.free(lead.progressNote),
        handlingNote: this.free(lead.handlingNote),
        extraInfo: this.free(lead.extraInfo),
        assignee: detail.assignee
          ? this.agentToken(detail.assignee.agentCode, detail.assignee.name)
          : null,
        assignedAt: when(lead.assignedAt),
        firstContactAt: when(lead.firstContactAt),
        lastContactAt: when(lead.lastContactAt),
        nextActionAt: when(lead.nextActionAt),
        policy: lead.policyNo
          ? this.names.tokenFor('P', lead.policyNo, lead.policyNo)
          : null,
        // Notes reach the AI only when the asker reads them on screen (decided 29/11/2026)
        notes: detail.interactions.slice(-20).map((item) =>
          compact({
            at: when(item.occurredAt),
            type: item.type,
            outcome: item.outcome,
            note: this.free(item.note),
          }),
        ),
        comments: detail.comments.slice(-10).map((item) =>
          compact({
            at: when(item.createdAt),
            by: userToken(item.authorUserId),
            text: this.free(item.body),
          }),
        ),
        openTasks: detail.tasks
          .filter((task) => task.status === 'OPEN')
          .map((task) =>
            compact({ title: this.free(task.title), due: when(task.dueAt) }),
          ),
      }),
    );
  }

  /** get_client: Client 360 behind a token (AI-4). */
  async client(token: string): Promise<string> {
    const id = this.idOf(token, 'K');
    return (id && (await this.clientData(id))) ?? NOT_FOUND(token);
  }

  /**
   * The client as the AI reads it, or null when unseen (AI-5). Without CUS-9's VIEW_CLIENT:
   * AI_READ stands for it.
   */
  async clientData(id: string): Promise<string | null> {
    if (!hasClientBook(this.actor)) return null;
    if (!(await this.services.gate.clients([id])).has(id)) return null;
    let detail: Awaited<ReturnType<ClientsService['detail']>>;
    try {
      detail = await this.services.clients.detail(this.actor, id, {
        audit: false,
      });
    } catch {
      return null;
    }
    const { client } = detail;
    const self = this.names.tokenFor('K', client.id, client.name);
    const person = (
      personId: string | null,
      name: string | null | undefined,
    ) =>
      personId
        ? this.names.tokenFor('K', personId, name ?? personId)
        : name
          ? this.names.tokenFor('N', `name:${name}`, name)
          : null;
    this.reads.push({ entity: 'client', id: client.id });
    return JSON.stringify(
      compact({
        client: self,
        tier: client.tier,
        gender: client.gender,
        age: ageOf(client.dob, this.today),
        maritalStatus: client.maritalStatus,
        activePolicies: client.activePolicies,
        lapsedPolicies: client.lapsedPolicies,
        agents: client.agents.map((agent) =>
          this.agentToken(agent.agentCode, agent.name),
        ),
        policies: detail.policies.map((policy) =>
          compact({
            policy: this.names.tokenFor('P', policy.policyNo, policy.policyNo),
            status: policy.status,
            active: policy.active,
            clientRoles: policy.roles,
            people: policy.people
              .filter((item) => !item.self)
              .map((item) =>
                compact({
                  who: person(item.clientId, item.name),
                  roles: item.roles,
                }),
              ),
            effectiveDate: policy.effectiveDate,
            maturityDate: policy.maturityDate,
            premiumFrequency: policy.premiumFrequency,
            premiumDueDate: policy.premiumDueDate,
            basePremiumVnd: policy.basePremiumVnd,
            unpaidPremiumVnd: policy.unpaidPremiumVnd,
            aplDebtVnd: policy.aplDebtVnd,
            graceEndDate: policy.graceEndDate,
            mainSumAssuredVnd: policy.mainSumAssuredVnd,
            products: policy.products.map((product) =>
              compact({
                name: product.catalogueName ?? product.productName,
                role: product.productRole,
                group: product.group,
                insured: person(product.insuredClientId, product.insuredName),
                sumAssuredVnd: product.sumAssuredVnd,
                annualPremiumVnd: product.annualPremiumVnd,
                status: product.status,
                termYears: product.termYears,
              }),
            ),
          }),
        ),
        applications: detail.applications.map((application) =>
          compact({
            status: application.status,
            product: application.productName ?? application.productCode,
            createdDate: application.createdDate,
            issuedDate: application.issuedDate,
          }),
        ),
      }),
    );
  }

  async leadList(view: 'all' | 'overdue' | 'new' | 'caring'): Promise<string> {
    const query = {
      page: 1,
      pageSize: LIST_SIZE,
      ...(view === 'overdue' ? { overdue: '1' } : {}),
      ...(view === 'new' ? { isNew: '1' } : {}),
      ...(view === 'caring' ? { care: 'CARING' } : {}),
    } as ListLeadsQueryDto;
    const page = await this.services.leads.list(this.actor, query);
    const allowed = await this.services.gate.leads(
      page.items.map((row) => row.id),
    );
    const rows = page.items.filter((row) => allowed.has(row.id));
    this.reads.push({
      entity: 'lead',
      id: null,
      meta: { list: view, count: rows.length },
    });
    return JSON.stringify({
      total: rows.length < page.items.length ? rows.length : page.total,
      leads: rows.map((row) =>
        compact({
          lead: this.names.tokenFor('L', row.id, row.fullName),
          stage: row.stage,
          interest: row.interest,
          careStatus: row.careStatus,
          source: row.source,
          leadDate: row.leadDate,
          assignee: this.agentToken(row.assignedAgentCode, row.agentName),
          lastContactAt: when(row.lastContactAt),
          nextActionAt: when(row.nextActionAt),
          overdue: row.overdue || null,
          isNew: row.isNew || null,
        }),
      ),
    });
  }

  async clientList(signal?: ListClientsQueryDto['signal']): Promise<string> {
    if (!hasClientBook(this.actor)) return JSON.stringify({ clients: [] });
    const page = await this.services.clients.list(this.actor, {
      page: 1,
      pageSize: LIST_SIZE,
      ...(signal ? { signal } : {}),
    } as ListClientsQueryDto);
    const allowed = await this.services.gate.clients(
      page.items.map((row) => row.id),
    );
    const rows = page.items.filter((row) => allowed.has(row.id));
    this.reads.push({
      entity: 'client',
      id: null,
      meta: { list: signal ?? 'all', count: rows.length },
    });
    return JSON.stringify({
      total: rows.length < page.items.length ? rows.length : page.total,
      clients: rows.map((row) => {
        const { id, name, tier, activePolicies, nextDue, agents, ...rest } =
          row;
        const flags = Object.entries(rest)
          .filter(
            ([key, value]) =>
              value === true && !['manual', 'verified'].includes(key),
          )
          .map(([key]) => key);
        return compact({
          client: this.names.tokenFor('K', id, name),
          tier,
          activePolicies,
          nextPremiumDue: nextDue,
          agents: agents.map((agent) =>
            this.agentToken(agent.agentCode, agent.name),
          ),
          signals: flags,
        });
      }),
    });
  }

  /** AI-4 GENERAL: the user's day, as on the "Hôm nay" panel. */
  async myDay(): Promise<string> {
    const day = await this.services.work.today(this.actor);
    const allowed = await this.services.gate.clients([
      ...day.care.premiumDue.map((item) => item.clientId),
      ...day.care.birthdays.map((item) => item.clientId),
    ]);
    const taskLine = (task: { title: string; dueAt: Date | string }) =>
      compact({ title: this.free(task.title), due: when(task.dueAt) });
    return JSON.stringify(
      compact({
        today: day.today,
        overdueTasks: day.tasks.overdue.slice(0, 20).map(taskLine),
        todayTasks: day.tasks.today.slice(0, 20).map(taskLine),
        leadCounts: day.leads,
        newLeadsToday: day.newLeadsToday,
        premiumDueThisWeek: day.care.premiumDue
          .filter((item) => allowed.has(item.clientId))
          .map((item) =>
          compact({
            client: this.names.tokenFor('K', item.clientId, item.name),
            policy: this.names.tokenFor('P', item.policyNo, item.policyNo),
            date: item.date,
            amountVnd: item.amountVnd,
          }),
        ),
        birthdaysThisWeek: day.care.birthdays
          .filter((item) => allowed.has(item.clientId))
          .map((item) =>
          compact({
            client: this.names.tokenFor('K', item.clientId, item.name),
            date: item.date,
            isToday: item.isToday || null,
          }),
        ),
      }),
    );
  }

  /** AI-23: the tools this person's assistant may call; none for a role that reads no CRM data. */
  tools(): StructuredToolInterface[] {
    if (!readsCrm(this.actor)) return [];
    const token = z
      .string()
      .min(2)
      .max(12)
      .describe('A token from this conversation, such as L3');
    const list: StructuredToolInterface[] = [
      tool(() => this.myDay(), {
        name: 'my_day',
        description:
          "The user's day: overdue and today's tasks, lead counts, premiums due and client birthdays this week.",
        schema: z.object({}),
      }),
      tool(({ view }) => this.leadList(view), {
        name: 'list_leads',
        description:
          'Open leads the user sees, most urgent first (at most 40). view: all, overdue, new (newly assigned, not yet opened) or caring.',
        schema: z.object({
          view: z.enum(['all', 'overdue', 'new', 'caring']).default('all'),
        }),
      }),
      tool(({ lead }) => this.lead(lead), {
        name: 'get_lead',
        description:
          'One lead: stage, interest, product, contacts and notes, comments, open tasks.',
        schema: z.object({ lead: token }),
      }),
    ];
    if (hasClientBook(this.actor))
      list.push(
        tool(({ signal }) => this.clientList(signal), {
          name: 'list_clients',
          description:
            "Clients the user looks after (at most 40), those with a care signal first. signal: due (premium due), debt, maturity, birthday or lapsed.",
          schema: z.object({
            signal: z
              .enum(['due', 'debt', 'maturity', 'birthday', 'lapsed'])
              .optional(),
          }),
        }),
        tool(({ client }) => this.client(client), {
          name: 'get_client',
          description:
            'One client: tier, age, policies with products, premiums, debts, dates and the people on them.',
          schema: z.object({ client: token }),
        }),
      );
    return list;
  }
}
