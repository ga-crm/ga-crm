import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { FeedbackImage, FeedbackKind, SentState } from './feedback.rules.js';

export interface NewFeedback {
  id: string;
  tenantId: string;
  authorId: string;
  kind: FeedbackKind;
  body: string;
  page: string | null;
  images: FeedbackImage[];
}

export interface FeedbackRow {
  id: string;
  kind: FeedbackKind;
  body: string;
  page: string | null;
  images: FeedbackImage[];
  createdAt: Date;
  authorId: string;
  authorName: string;
  authorCode: string | null;
}

/** How much the person sent since `since`, and the oldest of it. */
export async function sentSince(
  db: EntityManager,
  tenantId: string,
  authorId: string,
  since: Date,
): Promise<SentState> {
  const [row] = await rowsOf<{ count: string; oldest: Date | null }>(
    db,
    `SELECT count(*) AS count, min(created_at) AS oldest FROM feedback
      WHERE tenant_id = $1 AND author_id = $2 AND created_at > $3`,
    [tenantId, authorId, since],
  );
  return { count: Number(row?.count ?? 0), oldest: row?.oldest ?? null };
}

export async function insertFeedback(db: EntityManager, row: NewFeedback): Promise<void> {
  await rowsOf(
    db,
    `INSERT INTO feedback (id, tenant_id, author_id, kind, body, page, images)
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [row.id, row.tenantId, row.authorId, row.kind, row.body, row.page, JSON.stringify(row.images)],
  );
}

/** The GA's feedback, newest first, with the sender's name and agent code. */
export async function feedbackPage(
  db: EntityManager,
  tenantId: string,
  filter: { kind?: FeedbackKind; limit: number; offset: number },
): Promise<{ rows: FeedbackRow[]; total: number }> {
  const params = [tenantId, filter.kind ?? null];
  const where = `f.tenant_id = $1 AND ($2::text IS NULL OR f.kind = $2)`;
  const rows = await rowsOf<FeedbackRow>(
    db,
    `SELECT f.id, f.kind, f.body, f.page, f.images, f.created_at AS "createdAt",
            f.author_id AS "authorId", u.name AS "authorName", u.agent_code AS "authorCode"
       FROM feedback f JOIN users u ON u.id = f.author_id
      WHERE ${where}
      ORDER BY f.created_at DESC, f.id DESC
      LIMIT $3 OFFSET $4`,
    [...params, filter.limit, filter.offset],
  );
  const [count] = await rowsOf<{ total: string }>(
    db,
    `SELECT count(*) AS total FROM feedback f WHERE ${where}`,
    params,
  );
  return { rows, total: Number(count?.total ?? 0) };
}

/** The screenshots of one feedback, or null when the GA has no such feedback. */
export async function feedbackImages(
  db: EntityManager,
  tenantId: string,
  id: string,
): Promise<FeedbackImage[] | null> {
  const [row] = await rowsOf<{ images: FeedbackImage[] }>(
    db,
    `SELECT images FROM feedback WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id],
  );
  return row ? row.images : null;
}
