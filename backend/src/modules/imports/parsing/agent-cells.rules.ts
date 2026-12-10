import { normalizePhone } from '../../../common/normalize.js';
import { AGENT_RANKS } from '../../agents/agents.api.js';
import type { AgentRank, ParsedAgentRow } from '../../agents/agents.api.js';
import type { SheetTemplate } from '../templates/sheet-template.types.js';
import { asText, matchList, MAX_TEXT, readDateCell } from './cells.rules.js';
import type { Cell, CellIssue } from './cells.rules.js';

/** The agent form's limit for a name (agents DTO). */
const AGENT_NAME_MAX = 200;

export interface AgentRef {
  rank: AgentRank;
  code: string;
  name: string;
}

/**
 * AGT-2, with spaces allowed around ":" and "-" (decided 10/12/2026: Success files and agents
 * typing by hand write "FC : 1190977 - Name", which the spec's regex refused).
 */
export function parseAgentRef(value: string): AgentRef | null {
  const match = /^(\w+)\s*:\s*(\d+)\s*-(.+)$/.exec(value.trim());
  if (!match) return null;
  const rank = match[1].toUpperCase() as AgentRank;
  if (!AGENT_RANKS.includes(rank)) return null;
  const name = match[3].trim();
  return name ? { rank, code: match[2], name } : null;
}

/** Section 19.2: every cell of one row. Returns the record, or the reasons it cannot be used. */
export function parseAgentRow(
  template: SheetTemplate,
  fields: readonly string[],
  cells: readonly Cell[],
): { data: ParsedAgentRow | null; key: string; issues: CellIssue[] } {
  const issues: CellIssue[] = [];
  const raw = new Map(
    fields.map((field, index) => [field, asText(cells[index])]),
  );
  const values: Record<string, string | null> = {};
  let agent: AgentRef | null = null;
  let manager: AgentRef | null = null;

  for (const column of template.columns) {
    if (!raw.has(column.field)) continue;
    const text = raw.get(column.field)!;
    if (!text) {
      if (column.requiredColumn && !column.allowBlank) {
        issues.push({ column: column.header, code: 'required' });
      }
      values[column.field] = null;
      continue;
    }
    // Decided 30/11/2026: the same limits as the agent form (maxLength in agent-sheet.data.ts)
    if (text.length > (column.maxLength ?? MAX_TEXT)) {
      issues.push({ column: column.header, code: 'too_long' });
      continue;
    }
    if (column.type === 'agentRef') {
      const parsed = parseAgentRef(text);
      // The name inside "RANK: code-Name" keeps the agent form's 200 characters
      if (parsed && parsed.name.length > AGENT_NAME_MAX) {
        issues.push({ column: column.header, code: 'too_long' });
      } else if (!parsed) {
        issues.push({
          column: column.header,
          code: 'invalid_agent_ref',
          value: text,
        });
      } else if (column.field === 'agent') {
        agent = parsed;
      } else {
        manager = parsed;
      }
    } else if (column.type === 'date') {
      const parsed = readDateCell(column.field, text);
      if ('code' in parsed)
        issues.push({ column: column.header, code: parsed.code, value: text });
      else values[column.field] = parsed.date;
    } else if (column.type === 'list') {
      const parsed = matchList(text, column.list ?? []);
      if (!parsed)
        issues.push({
          column: column.header,
          code: 'invalid_list',
          value: text,
        });
      else values[column.field] = parsed;
    } else {
      values[column.field] =
        column.field === 'phone' ? normalizePhone(text) : text;
    }
  }

  const resolvedAgent = agent as AgentRef | null;
  const resolvedManager = manager as AgentRef | null;
  if (resolvedAgent && resolvedManager?.code === resolvedAgent.code) {
    issues.push({ column: 'Quản lý', code: 'self_manager' });
  }
  // As the agent form and API check it: an agent cannot stop before they start
  if (values.endDate && values.startDate && values.endDate < values.startDate) {
    issues.push({
      column:
        template.columns.find((column) => column.field === 'endDate')?.header ??
        'endDate',
      code: 'end_before_start',
      value: raw.get('endDate'),
    });
  }
  const key = resolvedAgent?.code ?? raw.get('agent') ?? '';
  if (issues.length > 0 || !resolvedAgent) return { data: null, key, issues };

  return {
    data: agentRowOf(resolvedAgent, resolvedManager, values),
    key,
    issues,
  };
}

/** The record of a row with no issues: the agent, their manager and the cells the file has. */
function agentRowOf(
  agent: AgentRef,
  manager: AgentRef | null,
  values: Record<string, string | null>,
): ParsedAgentRow {
  const optional = Object.fromEntries(
    ['gender', 'dob', 'phone', 'endDate', 'officeCode']
      .filter((field) => field in values)
      .map((field) => [field, values[field]]),
  );
  return {
    agentCode: agent.code,
    name: agent.name,
    rank: agent.rank,
    managerCode: manager?.code ?? null,
    managerName: manager?.name,
    managerRank: manager?.rank,
    status: values.status!,
    startDate: values.startDate!,
    ...optional,
  };
}
