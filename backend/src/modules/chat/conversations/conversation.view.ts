import { unreadOf } from '../shared/chat.rules.js';
import type { ConversationListRow } from '../shared/chat.types.js';

/** A colleague to start a conversation with. */
export function toColleague(row: {
  id: string;
  name: string;
  email: string;
  agent_code: string | null;
}) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    agentCode: row.agent_code,
  };
}

/** One line of the conversation list: a one-to-one is titled with the other person's name. */
export function toConversationItem(row: ConversationListRow) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.kind === 'DIRECT' ? row.other_name : row.title,
    other:
      row.kind === 'DIRECT' && row.other_id
        ? {
            id: row.other_id,
            name: row.other_name,
            active: row.other_status === 'ACTIVE',
          }
        : null,
    memberCount: row.member_count,
    role: row.role,
    muted: row.muted,
    pinned: !!row.pinned_at,
    lastSeq: Number(row.last_seq),
    unread: unreadOf(
      Number(row.last_seq),
      Number(row.last_read_seq),
      Number(row.joined_seq),
    ),
    lastMessage: row.lm_seq
      ? {
          seq: Number(row.lm_seq),
          kind: row.lm_kind,
          body: row.lm_body,
          data: row.lm_data,
          senderId: row.lm_sender_id,
          senderName: row.lm_sender_name,
          deleted: !!row.lm_deleted_at,
          createdAt: row.lm_created_at,
        }
      : null,
    updatedAt: row.last_message_at ?? row.created_at,
  };
}
