import type { EntityManager } from 'typeorm';

/** AI-7: pins the transaction to one user, for the RESTRICTIVE policies on `app_user()`. */
export async function pinUser(
  db: EntityManager,
  userId: string,
): Promise<void> {
  await db.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
}
