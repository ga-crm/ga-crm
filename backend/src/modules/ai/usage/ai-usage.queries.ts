import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { AiUsage } from './ai-usage.rules.js';

/** One model call as AI-35 and AI-38 count it; the conversation's text is never in it. */
export interface UsageRow {
  tenantId: string;
  userId: string;
  conversationId: string;
  /** The answer a chat call wrote; null for the router, summaries and suggestions. */
  messageId?: string | null;
  agentKind: string;
  feature: string;
  task?: string | null;
  tier: string;
  provider: string;
  model: string;
  usage: AiUsage;
  estimated: boolean;
}

export async function insertUsage(
  db: EntityManager,
  row: UsageRow,
): Promise<void> {
  await db.query(
    `INSERT INTO ai_usage
       (tenant_id, user_id, conversation_id, message_id, agent_kind, feature, task, tier,
        provider, model, input_tokens, cache_read_tokens, cache_write_tokens,
        output_tokens, reasoning_tokens, estimated)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
    [
      row.tenantId,
      row.userId,
      row.conversationId,
      row.messageId ?? null,
      row.agentKind,
      row.feature,
      row.task ?? null,
      row.tier,
      row.provider,
      row.model,
      row.usage.input,
      row.usage.cacheRead,
      row.usage.cacheWrite,
      row.usage.output,
      row.usage.reasoning,
      row.estimated,
    ],
  );
}

/** AI-13: tokens in and out this calendar month in Vietnam time (DATA-2), every user of the GA. */
export async function tokensThisMonth(
  db: EntityManager,
  tenantId: string,
): Promise<number> {
  const [row] = await rowsOf<{ used: string }>(
    db,
    `SELECT coalesce(sum(input_tokens + output_tokens), 0) AS used
       FROM ai_usage
      WHERE tenant_id = $1
        AND created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh')
                            AT TIME ZONE 'Asia/Ho_Chi_Minh'`,
    [tenantId],
  );
  return Number(row.used);
}
