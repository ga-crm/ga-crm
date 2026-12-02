/** LEAD-28: one agent's time with a lead. */
export interface Handover {
  agentCode: string;
  from: Date;
  /** null while the agent still holds the lead. */
  to: Date | null;
  /** Whole days held, up to now for the current holder. */
  days: number;
  /** Contacts (CALL, ZALO, MEETING) this agent recorded while holding the lead. */
  contacts: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * LEAD-28 "Lịch sử phụ trách": who held the lead, when, for how long and how many contacts they
 * made, from the `assignee` history rows in order. A lead that arrived already assigned (its first
 * row moves it away from someone) counts that first holder from the moment the lead was created.
 */
export function handoverHistory(input: {
  rows: readonly {
    oldValue?: string | null;
    newValue?: string | null;
    changedAt: Date;
  }[];
  contacts: readonly { agentCode?: string | null; occurredAt: Date }[];
  currentAgent?: string | null;
  createdAt: Date;
  assignedAt?: Date | null;
  now: Date;
}): Handover[] {
  const rows = [...input.rows].sort(
    (a, b) => a.changedAt.getTime() - b.changedAt.getTime(),
  );
  const spans: { agentCode: string; from: Date; to: Date | null }[] = [];
  if (rows.length === 0) {
    if (input.currentAgent)
      spans.push({
        agentCode: input.currentAgent,
        from: input.assignedAt ?? input.createdAt,
        to: null,
      });
  } else {
    if (rows[0].oldValue)
      spans.push({
        agentCode: rows[0].oldValue,
        from: input.createdAt,
        to: rows[0].changedAt,
      });
    rows.forEach((row, index) => {
      if (row.newValue)
        spans.push({
          agentCode: row.newValue,
          from: row.changedAt,
          to: rows[index + 1]?.changedAt ?? null,
        });
    });
  }
  return spans.map((span) => {
    const end = span.to ?? input.now;
    return {
      ...span,
      days: Math.max(
        0,
        Math.floor((end.getTime() - span.from.getTime()) / DAY_MS),
      ),
      contacts: input.contacts.filter(
        (contact) =>
          contact.agentCode === span.agentCode &&
          contact.occurredAt >= span.from &&
          (span.to === null || contact.occurredAt < span.to),
      ).length,
    };
  });
}
