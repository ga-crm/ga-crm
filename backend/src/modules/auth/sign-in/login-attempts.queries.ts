import type { EntityManager } from 'typeorm';

/** The long locks among these ids. */
export async function lockedUntil(
  db: EntityManager,
  lockIds: string[],
): Promise<{ locked_until: Date | null }[]> {
  return (await db.query(
    `SELECT locked_until FROM login_attempts WHERE id = ANY($1::text[])`,
    [lockIds],
  )) as { locked_until: Date | null }[];
}

/** A success ends the failure run and gives back the slots it took. */
export async function releaseAttempts(
  db: EntityManager,
  lockIds: string[],
  slots: string[],
): Promise<void> {
  await db.query(`DELETE FROM login_attempts WHERE id = ANY($1::text[])`, [
    lockIds,
  ]);
  await db.query(
    `UPDATE login_attempts SET count = count - 1 WHERE id = ANY($1::text[])`,
    [slots],
  );
}

/** One more failure in the run of this lock id; returns the run's length. */
export async function countFailure(
  db: EntityManager,
  id: string,
  expiresAt: Date,
): Promise<number> {
  const [lock] = (await db.query(
    `INSERT INTO login_attempts (id, count, expires_at) VALUES ($1, 1, $2)
           ON CONFLICT (id) DO UPDATE SET count = login_attempts.count + 1, expires_at = $2
           RETURNING count`,
    [id, expiresAt],
  )) as { count: number }[];
  return lock.count;
}

export async function lockUntil(
  db: EntityManager,
  id: string,
  until: Date,
): Promise<void> {
  await db.query(`UPDATE login_attempts SET locked_until = $2 WHERE id = $1`, [
    id,
    until,
  ]);
}

/** Takes a slot of a window; returns how many are taken. */
export async function takeSlot(
  db: EntityManager,
  id: string,
  expiresAt: Date,
): Promise<number> {
  const [attempt] = (await db.query(
    // Kept a little past the window; a maintenance job removes expired rows
    `INSERT INTO login_attempts (id, count, expires_at) VALUES ($1, 1, $2)
         ON CONFLICT (id) DO UPDATE SET count = login_attempts.count + 1
         RETURNING count`,
    [id, expiresAt],
  )) as { count: number }[];
  return attempt.count;
}
