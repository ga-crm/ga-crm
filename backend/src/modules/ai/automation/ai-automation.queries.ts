import type { EntityManager } from 'typeorm';
import { rowsOf } from '../../../core/persistence/sql.js';
import type { Switches } from './ai-automation.rules.js';

export function switchesOf(
  db: EntityManager,
  tenantId: string,
  userId: string,
): Promise<Switches[]> {
  return rowsOf<Switches>(
    db,
    `SELECT morning, new_lead AS "newLead", care, weekly FROM ai_automations
      WHERE tenant_id = $1 AND user_id = $2`,
    [tenantId, userId],
  );
}

/** Only the switches given change; the others keep their value (off for a new row). */
export async function saveSwitches(
  db: EntityManager,
  tenantId: string,
  userId: string,
  switches: Partial<Switches>,
): Promise<void> {
  await db.query(
    `INSERT INTO ai_automations (tenant_id, user_id, morning, new_lead, care, weekly)
     VALUES ($1, $2, coalesce($3, false), coalesce($4, false), coalesce($5, false), coalesce($6, false))
     ON CONFLICT (tenant_id, user_id) DO UPDATE
       SET morning = coalesce($3, ai_automations.morning),
           new_lead = coalesce($4, ai_automations.new_lead),
           care = coalesce($5, ai_automations.care),
           weekly = coalesce($6, ai_automations.weekly)`,
    [
      tenantId,
      userId,
      switches.morning ?? null,
      switches.newLead ?? null,
      switches.care ?? null,
      switches.weekly ?? null,
    ],
  );
}

/** Everyone of the GA with at least one switch on. */
export function switchedOn(
  db: EntityManager,
  tenantId: string,
): Promise<(Switches & { userId: string })[]> {
  return rowsOf<Switches & { userId: string }>(
    db,
    `SELECT user_id AS "userId", morning, new_lead AS "newLead", care, weekly
       FROM ai_automations
      WHERE tenant_id = $1 AND (morning OR new_lead OR care OR weekly)`,
    [tenantId],
  );
}
