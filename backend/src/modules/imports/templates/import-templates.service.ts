import { Injectable } from '@nestjs/common';
import { forbidden } from '../../../common/errors.js';
import type { Actor } from '../../../common/rbac.js';
import { AgentsService } from '../../agents/agents.api.js';
import { matchAgent } from '../../leads/leads.api.js';
import { permissionFor, scopeOf } from '../shared/import.access.js';
import type { ImportKind } from '../shared/import.entities.js';
import { buildTemplate } from '../shared/import-workbook.util.js';
import { LEADS_SHEET } from './lead-sheet.data.js';

/** IMP-11, IMP-23 and IMP-24: the template files and what the lead mapping screen needs. */
@Injectable()
export class ImportTemplatesService {
  constructor(private readonly agentsService: AgentsService) {}

  template(
    actor: Actor,
    kind: ImportKind,
    only?: readonly string[],
  ): Promise<Buffer> {
    scopeOf(actor);
    if (!actor.permissions.includes(permissionFor(kind))) throw forbidden();
    return buildTemplate(kind, only);
  }

  /** IMP-23 and IMP-24: what the mapping screen needs. */
  async leadSetup(actor: Actor) {
    const agents = await this.agentsService.listForPicker(scopeOf(actor));
    return {
      columns: LEADS_SHEET.columns.map((column) => ({
        field: column.field,
        header: column.header,
        required: column.requiredColumn,
        aliases: column.aliases ?? [],
      })),
      agents,
    };
  }

  /** IMP-24: automatic matches, for the person to confirm or change. */
  async matchAgents(actor: Actor, values: string[]) {
    const agents = await this.agentsService.listForPicker(scopeOf(actor));
    return {
      matches: [...new Set(values)].map((value) => ({
        value,
        agentCode: matchAgent(value, agents)?.agentCode ?? null,
      })),
    };
  }
}
