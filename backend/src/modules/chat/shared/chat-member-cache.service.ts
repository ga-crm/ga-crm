import { Injectable } from '@nestjs/common';

/** How long the member list of a conversation is reused for typing indicators. */
const MEMBERS_CACHE_MS = 15_000;

/**
 * Member ids of conversations, kept briefly so a typing indicator does not query the database each
 * time. Adding or removing members forgets the conversation's entry.
 */
@Injectable()
export class ChatMemberCache {
  private readonly entries = new Map<string, { at: number; ids: string[] }>();

  /** The cached ids, while fresh. */
  fresh(id: string): string[] | null {
    const cached = this.entries.get(id);
    return cached && Date.now() - cached.at < MEMBERS_CACHE_MS
      ? cached.ids
      : null;
  }

  remember(id: string, ids: string[]): void {
    this.entries.set(id, { at: Date.now(), ids });
  }

  forget(id: string): void {
    this.entries.delete(id);
  }
}
