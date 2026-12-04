import type { MessageRow } from './chat.types.js';

export function toMessage(row: MessageRow) {
  return {
    conversationId: row.conversation_id,
    seq: Number(row.seq),
    id: row.id,
    senderId: row.sender_id,
    senderName: row.sender_name,
    kind: row.kind,
    body: row.body,
    data: row.data,
    mentions: row.mentions,
    editedAt: row.edited_at,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
  };
}
export type ChatMessage = ReturnType<typeof toMessage>;

/**
 * A page from `limit + 1` rows: the extra row only says there is more. Rows read newest first
 * are turned back to oldest first.
 */
export function toPage(
  rows: MessageRow[],
  limit: number,
  newestFirst: boolean,
) {
  const hasMore = rows.length > limit;
  const kept = rows.slice(0, limit);
  return {
    items: (newestFirst ? kept.reverse() : kept).map(toMessage),
    hasMore,
  };
}
