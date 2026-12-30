import type { SelectQueryBuilder } from 'typeorm';
import { departedCodesSql } from '../../access/access.api.js';
import { STOPPED_AGENT_STATUS } from '../../agents/agents.api.js';
import type { Lead } from '../shared/lead.entities.js';
import type { LeadPool } from './lead-pool.constants.js';

/** The customer filled a public form again since the lead came in or went back to the pool (CMP-4). */
const REREGISTERED = `EXISTS (
  SELECT 1 FROM interactions i
   WHERE i.tenant_id = lead.tenantId AND i.lead_id = lead.id AND i.source = 'FORM'
     AND i.occurred_at > COALESCE(lead.releasedAt, lead.createdAt))`;

/** Still held by someone who has left (open question 12e). */
const DEPARTED = `lead.assignedAgentCode IN ${departedCodesSql(':tenantId', ':stoppedStatus')}`;

/** One group of the pool. */
export function poolLeads(
  builder: SelectQueryBuilder<Lead>,
  pool: LeadPool,
): SelectQueryBuilder<Lead> {
  // Decided 17/12/2026 (owner): "Tất cả" counts the leads of people who have left too
  if (pool === 'ALL')
    return builder.andWhere(`(lead.assignedAgentCode IS NULL OR ${DEPARTED})`, {
      stoppedStatus: STOPPED_AGENT_STATUS,
    });
  if (pool === 'DEPARTED')
    return builder.andWhere(DEPARTED, { stoppedStatus: STOPPED_AGENT_STATUS });
  builder.andWhere('lead.assignedAgentCode IS NULL');
  if (pool === 'REREGISTERED') return builder.andWhere(REREGISTERED);
  builder.andWhere(`NOT ${REREGISTERED}`);
  return pool === 'NEW'
    ? builder.andWhere('lead.releasedAt IS NULL')
    : builder.andWhere('lead.releaseReason = :poolReason', {
        poolReason: pool,
      });
}

/**
 * Decided 30/12/2026 (owner): a customer who handed in an application (HSYCBH), has a policy issued
 * or is closed as won is followed on the client side, so an agent's list in "Báo cáo lead" leaves them out.
 */
export function notClientLeads(
  builder: SelectQueryBuilder<Lead>,
): SelectQueryBuilder<Lead> {
  return builder.andWhere(
    `lead.stage NOT IN ('SUBMITTED', 'ISSUED') AND lead.careStatus IS DISTINCT FROM 'WON'`,
  );
}

/** Decided 17/12/2026 (owner): "Lead hoạt động" lists only the leads someone holds. */
export function heldLeads(
  builder: SelectQueryBuilder<Lead>,
): SelectQueryBuilder<Lead> {
  return builder.andWhere('lead.assignedAgentCode IS NOT NULL');
}
