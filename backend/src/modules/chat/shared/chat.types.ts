import type { ChatRole } from './chat.rules.js';

export type ConversationKind = 'DIRECT' | 'GROUP';

/** What SYSTEM messages record; the browser words them. */
export type SystemEvent =
  | { event: 'created' }
  | { event: 'renamed'; title: string }
  | { event: 'added'; userIds: string[] }
  | { event: 'removed'; userIds: string[] }
  | { event: 'left'; newOwnerId?: string }
  | { event: 'role'; userIds: string[]; role: 'ADMIN' | 'MEMBER' };

export interface MessageRow {
  conversation_id: string;
  seq: string;
  id: string;
  sender_id: string | null;
  sender_name: string | null;
  kind: 'TEXT' | 'SYSTEM';
  body: string | null;
  data: Record<string, unknown>;
  mentions: string[];
  edited_at: Date | null;
  deleted_at: Date | null;
  created_at: Date;
}

/** A message to store; the conversation gives it the next number. */
export interface NewMessage {
  senderId: string | null;
  senderName: string | null;
  kind: 'TEXT' | 'SYSTEM';
  body: string | null;
  data?: Record<string, unknown>;
  mentions?: string[];
  clientMsgId?: string;
}

/** The actor's place in a conversation they are a current member of. */
export interface Membership {
  conversation_id: string;
  kind: ConversationKind;
  title: string | null;
  last_seq: string;
  role: ChatRole;
  joined_seq: string;
  last_read_seq: string;
}

/** A current member, in the order they joined. */
export interface ChatMember {
  id: string;
  name: string;
  role: ChatRole;
  lastReadSeq: number;
  active: boolean;
}

/** Which page of messages: before or after a number, `limit` at most. */
export interface MessagePageQuery {
  before?: number;
  after?: number;
  limit?: number;
}

/** One line of the actor's conversation list. */
export interface ConversationListRow {
  id: string;
  kind: ConversationKind;
  title: string | null;
  last_seq: string;
  last_message_at: Date | null;
  created_at: Date;
  role: ChatRole;
  joined_seq: string;
  last_read_seq: string;
  muted: boolean;
  pinned_at: Date | null;
  member_count: number;
  other_id: string | null;
  other_name: string | null;
  other_status: string | null;
  lm_seq: string | null;
  lm_kind: 'TEXT' | 'SYSTEM' | null;
  lm_body: string | null;
  lm_data: Record<string, unknown> | null;
  lm_sender_id: string | null;
  lm_sender_name: string | null;
  lm_deleted_at: Date | null;
  lm_created_at: Date | null;
}

/** A message found by search, with the conversation it belongs to. */
export interface SearchRow {
  conversation_id: string;
  seq: string;
  body: string;
  created_at: Date;
  sender_name: string | null;
  kind: ConversationKind;
  title: string | null;
  other_name: string | null;
}

/** K3: one conversation of the GA as the GA head's list shows it. */
export interface ReviewRow {
  id: string;
  kind: ConversationKind;
  title: string | null;
  last_seq: string;
  last_message_at: Date | null;
  created_at: Date;
  member_names: string[];
  total: number;
}
