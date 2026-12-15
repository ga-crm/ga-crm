import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import { AgentsService } from '../../agents/agents.api.js';
import { taskClients } from '../../clients/clients.api.js';
import { LeadAccess, taskLeads } from '../../leads/leads.api.js';
import type { TaskRow } from './task.queries.js';
import { runsGa } from '../../access/access.api.js';

/** A list of tasks as the API sends it: with lead, client and agent names, and who may change it. */
@Injectable()
export class TaskViewService {
  constructor(
    private readonly leadAccess: LeadAccess,
    private readonly agents: AgentsService,
  ) {}

  /** Lead names, client names and agent names for a list of tasks. */
  async views(actor: Actor, scope: Scope, items: TaskRow[], db: EntityManager) {
    const leadIds = [...new Set(items.flatMap((task) => task.leadId ?? []))];
    const clientIds = [
      ...new Set(items.flatMap((task) => task.clientId ?? [])),
    ];
    const leads = leadIds.length
      ? await taskLeads(db, scope.tenantId, leadIds)
      : [];
    const clients = clientIds.length
      ? await taskClients(db, scope.tenantId, clientIds)
      : [];
    const agentNames = await this.agents.namesByCode(
      scope,
      [...new Set(items.flatMap((task) => task.agentCode ?? []))],
      db,
    );
    const leadOf = new Map(leads.map((lead) => [lead.id, lead]));
    const clientOf = new Map(clients.map((client) => [client.id, client]));
    const isHead = runsGa(actor);
    const line = await this.leadAccess.lineOf(actor, db);
    return items.map((task) => {
      const lead = task.leadId ? leadOf.get(task.leadId) : undefined;
      const client = task.clientId ? clientOf.get(task.clientId) : undefined;
      // TASK-2 + NOTE-5: who may change it follows who works the lead or owns the client
      const canEdit = lead
        ? this.leadAccess.canWork(actor, lead, line)
        : client
          ? isHead ||
            (!!actor.agentCode &&
              client.ownerAgentCodes.includes(actor.agentCode))
          : task.createdBy === actor.id;
      return {
        id: task.id,
        kind: task.leadId ? 'lead' : task.clientId ? 'client' : 'personal',
        title: task.title,
        dueAt: task.dueAt,
        status: task.status,
        source: task.source,
        signal: task.signal ?? null,
        lead: lead ? { id: lead.id, fullName: lead.fullName } : null,
        client: client ? { id: client.id, name: client.name } : null,
        agentCode: task.agentCode ?? null,
        agentName: task.agentCode
          ? (agentNames.get(task.agentCode) ?? null)
          : null,
        doneAt: task.doneAt ?? null,
        canEdit,
      };
    });
  }
}
