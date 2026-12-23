import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { AgentsService } from '../../agents/agents.api.js';
import { asText } from '../parsing/cells.rules.js';
import { ImportValidationService } from '../planning/import-validation.service.js';
import { ImportRowsService } from '../sessions/import-rows.service.js';
import { ImportSessionService } from '../sessions/import-session.service.js';
import { scopeOf } from '../shared/import.access.js';
import {
  agentNamed,
  clientParts,
  leadPart,
} from '../google-sheet-reading/google-sheet-parts.rules.js';
import type { SheetData } from '../google-sheet-reading/google-sheet-reader.service.js';
import type { SheetRow } from '../google-sheet-reading/google-sheet-rows.rules.js';
import type { ClaimedLink } from './google-sheet.types.js';

const CHUNK = 500;

/** The rows of a run as an import of their own: read cell by cell, then planned (IMP-3 steps 1 to 4). */
@Injectable()
export class GoogleSheetImportService {
  constructor(
    private readonly imports: ImportSessionService,
    private readonly importRows: ImportRowsService,
    private readonly validation: ImportValidationService,
    private readonly agents: AgentsService,
  ) {}

  async check(
    owner: Actor,
    link: ClaimedLink,
    data: SheetData,
    rows: readonly SheetRow[],
  ): Promise<string> {
    const leads = link.kind === 'LEADS';
    const agentOf = await this.agentCodes(owner, link);
    const parts = leads
      ? [leadPart(data.tab.name, data.width, data.columns, rows)]
      : clientParts(
          data.width,
          data.columns,
          rows,
          data.rows,
          (cell) => agentOf(asText(cell)) ?? (asText(cell) || null),
        );
    const plan = await this.imports.create(
      owner,
      {
        fileName: `Google Sheet: ${data.title}`.slice(0, 200),
        sheets: parts.map(({ name, headers }) => ({ name, headers })),
        ...(leads
          ? {
              kind: 'LEADS' as const,
              mapping: {
                columns: Object.fromEntries(
                  data.columns.map((column) => [column.field, column.index]),
                ),
                agents: this.leadAgents(link, rows, agentOf),
              },
            }
          : { kind: 'SUCCESS' as const, scope: 'CLIENTS' as const }),
      },
      'GOOGLE_SHEET',
      link.handovers,
    );
    for (const sheet of plan.sheets) {
      if (sheet.status !== 'READY') continue;
      const part = parts.find(({ name }) => name === sheet.name)!;
      for (let at = 0; at < part.rows.length; at += CHUNK)
        await this.importRows.addRows(owner, plan.id, {
          sheet: sheet.name,
          rows: part.rows.slice(at, at + CHUNK).map((row) => ({
            r: row.r,
            c: sheet.fields.map((field) => row.cells[field] ?? null),
          })),
        });
    }
    await this.validation.validate(owner, plan.id);
    return plan.id;
  }

  /** IMP-24: as mapped, else the agent the name clearly is; null for a name nobody has. */
  private async agentCodes(owner: Actor, link: ClaimedLink) {
    const mapped = new Map(
      link.agents.map(({ value, agentCode }) => [value, agentCode]),
    );
    const known = await this.agents.listForPicker(scopeOf(owner));
    return (value: string): string | null =>
      mapped.get(value) ?? agentNamed(value, known);
  }

  /** The names of a lead sheet: those mapped ("chưa phân công" included), and new ones it can tell. */
  private leadAgents(
    link: ClaimedLink,
    rows: readonly SheetRow[],
    agentOf: (value: string) => string | null,
  ) {
    const mapped = new Set(link.agents.map(({ value }) => value));
    const fresh = new Set(rows.map((row) => asText(row.cells.agentValue)));
    return [
      ...link.agents,
      ...[...fresh].flatMap((value) => {
        const agentCode = value && !mapped.has(value) ? agentOf(value) : null;
        return agentCode ? [{ value, agentCode }] : [];
      }),
    ];
  }
}
