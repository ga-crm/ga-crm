import type { NamedRecord, RequestRow } from './assignment-requests.types.js';

/** What the request page reads besides the requests: names of records, people and agents. */
export interface RequestNames {
  records: Map<string, NamedRecord>;
  users: Map<string, string>;
  agents: Map<string, string>;
}

/** The leads (every kind but CLIENT) and the clients the requests name. */
export function recordIdsOf(rows: RequestRow[]): {
  leadIds: string[];
  clientIds: string[];
} {
  return {
    leadIds: rows.flatMap((row) =>
      row.kind === 'CLIENT' ? [] : row.recordIds,
    ),
    clientIds: rows.flatMap((row) =>
      row.kind === 'CLIENT' ? row.recordIds : [],
    ),
  };
}

/** Who asked and who answered. */
export const userIdsOf = (rows: RequestRow[]): string[] => [
  ...new Set(
    rows.flatMap((row) => [row.requestedBy, row.decidedBy ?? []].flat()),
  ),
];

/** The agents named: where the records go, and who has them now. */
export const agentCodesOf = (
  rows: RequestRow[],
  records: Map<string, NamedRecord>,
): string[] => [
  ...new Set(
    [
      ...rows.flatMap((row) => row.toAgentCode ?? []),
      ...[...records.values()].flatMap((item) => item.agentCode ?? []),
    ].filter(Boolean),
  ),
];

/** What the page shows: who asked, the customers by name, to whom, and the answer. Never a phone. */
export function requestView(row: RequestRow, names: RequestNames) {
  const agent = (code: string | null) =>
    code ? { code, name: names.agents.get(code) ?? null } : null;
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    createdAt: row.createdAt,
    decidedAt: row.decidedAt,
    note: row.note,
    reason: row.reason,
    requestedBy: names.users.get(row.requestedBy) ?? null,
    decidedBy: row.decidedBy ? (names.users.get(row.decidedBy) ?? null) : null,
    to: agent(row.toAgentCode),
    records: row.recordIds.map((id) => {
      const record = names.records.get(id);
      return {
        id,
        name: record?.name ?? null,
        from: agent(record?.agentCode ?? null),
        // Decided 16/12/2026: deleted, merged, erased, or gone for good (no row any more)
        deleted: !record || record.deleted === true,
      };
    }),
  };
}
