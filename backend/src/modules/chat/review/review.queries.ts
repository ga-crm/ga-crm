import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { ConversationKind } from '../shared/chat.types.js';

/** K3: any conversation of the GA, member or not. */
export async function conversationOfGa(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<{ kind: ConversationKind; title: string | null } | undefined> {
  const [conversation] = await rowsOf<{
    kind: ConversationKind;
    title: string | null;
  }>(
    db,
    `SELECT kind, title FROM conversations WHERE id = $1 AND tenant_id = $2`,
    [id, tenantId],
  );
  return conversation;
}
