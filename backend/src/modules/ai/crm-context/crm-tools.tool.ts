import { tool, type StructuredToolInterface } from '@langchain/core/tools';
import { z } from 'zod';
import type { Actor } from '../../../common/rbac.js';
import { hasClientBook } from '../../access/access.api.js';
import type {
  ClientDetailService,
  ClientListService,
} from '../../clients/clients.api.js';
import type {
  LeadDetailService,
  LeadListService,
} from '../../leads/leads.api.js';
import type { TodayService } from '../../work/work.api.js';
import type { Pseudonymizer } from '../privacy/pseudonymizer.rules.js';
import { readsCrm } from '../shared/ai.access.js';
import { clientData, getClient, listClients } from './client.tool.js';
import { vietnamToday } from './crm-format.rules.js';
import { getLead, leadData, listLeads } from './lead.tool.js';
import { myDay } from './my-day.tool.js';

export interface AiRead {
  entity: 'lead' | 'client';
  /** Null for a list: one event per list, with how many rows it held. */
  id: string | null;
  meta?: Record<string, unknown>;
}

export interface CrmServices {
  leadDetails: LeadDetailService;
  leadList: LeadListService;
  clientDetails: ClientDetailService;
  clientList: ClientListService;
  work: TodayService;
  /**
   * Slice 7b-5, layer 3: which of these records the database lets the assistant read for the
   * asker (`AiDb`). Every record passes it before the model sees anything about it.
   */
  gate: {
    leads(ids: string[]): Promise<Set<string>>;
    clients(ids: string[]): Promise<Set<string>>;
  };
}

/** What every tool of one answer works with. */
export interface CrmToolContext {
  actor: Actor;
  names: Pseudonymizer;
  services: CrmServices;
  /** Every record read, for AI_READ (AI-6). */
  reads: AiRead[];
  today: string;
}

/**
 * AI-23, AI-24: the assistant's read-only CRM tools for one answer. Each tool calls the same
 * service as the screen with the asker's own Actor (AI-5), so scope and phone masking are the
 * screen's (rule 3); its output is built field by field, with people and policies as tokens
 * (AI-19), never a phone, e-mail, address or birth date. Every read is kept for AI_READ (AI-6).
 */
export class CrmTools {
  private readonly ctx: CrmToolContext;

  constructor(actor: Actor, names: Pseudonymizer, services: CrmServices) {
    this.ctx = { actor, names, services, reads: [], today: vietnamToday() };
  }

  get reads(): AiRead[] {
    return this.ctx.reads;
  }

  /** The lead of the screen as the AI reads it, or null when the user does not see it (AI-5). */
  leadData(id: string): Promise<string | null> {
    return leadData(this.ctx, id);
  }

  /** The client of the screen as the AI reads it, or null when unseen (AI-5). */
  clientData(id: string): Promise<string | null> {
    return clientData(this.ctx, id);
  }

  /** AI-23: the tools this person's assistant may call; none for a role that reads no CRM data. */
  tools(): StructuredToolInterface[] {
    if (!readsCrm(this.ctx.actor)) return [];
    const token = z
      .string()
      .min(2)
      .max(12)
      .describe('A token from this conversation, such as L3');
    const list: StructuredToolInterface[] = [
      tool(() => myDay(this.ctx), {
        name: 'my_day',
        description:
          "The user's day: overdue and today's tasks, lead counts, premiums due and client birthdays this week.",
        schema: z.object({}),
      }),
      tool(({ view }) => listLeads(this.ctx, view), {
        name: 'list_leads',
        description:
          'Open leads the user sees, most urgent first (at most 40). view: all, overdue, new (newly assigned, not yet opened), high_potential or low_potential (being cared for, with a high or low chance of a sale).',
        schema: z.object({
          view: z
            .enum(['all', 'overdue', 'new', 'high_potential', 'low_potential'])
            .default('all'),
        }),
      }),
      tool(({ lead }) => getLead(this.ctx, lead), {
        name: 'get_lead',
        description:
          'One lead: stage, interest, product, contacts and notes, comments, open tasks.',
        schema: z.object({ lead: token }),
      }),
    ];
    if (hasClientBook(this.ctx.actor))
      list.push(
        tool(({ signal }) => listClients(this.ctx, signal), {
          name: 'list_clients',
          description:
            'Clients the user looks after (at most 40), those with a care signal first. signal: due (premium due), debt, maturity, birthday or lapsed.',
          schema: z.object({
            signal: z
              .enum(['due', 'debt', 'maturity', 'birthday', 'lapsed'])
              .optional(),
          }),
        }),
        tool(({ client }) => getClient(this.ctx, client), {
          name: 'get_client',
          description:
            'One client: tier, age, the care note of a client the user looks after, policies with products, premiums, debts, dates and the people on them.',
          schema: z.object({ client: token }),
        }),
      );
    return list;
  }
}
