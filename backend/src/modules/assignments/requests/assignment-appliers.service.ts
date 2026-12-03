import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import type { NamedRecord } from './assignment-requests.types.js';

/** LEAD, CLIENT: assigns the records as the director would, in a transaction of its own. */
export type AssignApplier = (
  actor: Actor,
  recordIds: string[],
  agentCode: string | null,
) => Promise<{ assigned: number }>;

/** SUPPORT: adds the supporter picked, which also closes the request (decided 29/11/2026). */
export type SupporterApplier = (
  actor: Actor,
  leadId: string,
  userId: string,
) => Promise<void>;

/** LEAVE_SUPPORT: lets the supporter go, inside the transaction that approves the request. */
export type LeaveApplier = (
  director: Actor,
  leadId: string,
  supporterId: string,
  db: EntityManager,
) => Promise<void>;

/** The name and assignee (or first owner) of each record the requests name, for the page. */
export type RecordNamer = (
  db: EntityManager,
  scope: Scope,
  ids: string[],
) => Promise<NamedRecord[]>;

/**
 * Approving a request changes leads or clients, whose modules ask this one for approval. So this
 * module declares what approving needs and they register at start-up instead of being imported
 * (docs/kien-truc-backend.md, section 6.2): leads for LEAD, SUPPORT and LEAVE_SUPPORT, clients for
 * CLIENT. The page of requests names the leads and clients the same way.
 */
@Injectable()
export class AssignmentAppliersService {
  private readonly assigners = new Map<'LEAD' | 'CLIENT', AssignApplier>();
  private supporter?: SupporterApplier;
  private leave?: LeaveApplier;
  private readonly namers = new Map<'LEAD' | 'CLIENT', RecordNamer>();

  onAssign(kind: 'LEAD' | 'CLIENT', applier: AssignApplier): void {
    this.assigners.set(kind, applier);
  }

  onSupporterPicked(applier: SupporterApplier): void {
    this.supporter = applier;
  }

  onLeaveApproved(applier: LeaveApplier): void {
    this.leave = applier;
  }

  onNames(kind: 'LEAD' | 'CLIENT', namer: RecordNamer): void {
    this.namers.set(kind, namer);
  }

  names(kind: 'LEAD' | 'CLIENT'): RecordNamer {
    return required(this.namers.get(kind), `the names of ${kind}`);
  }

  assign(kind: 'LEAD' | 'CLIENT'): AssignApplier {
    return required(this.assigners.get(kind), kind);
  }

  addSupporter(): SupporterApplier {
    return required(this.supporter, 'SUPPORT');
  }

  leaveSupport(): LeaveApplier {
    return required(this.leave, 'LEAVE_SUPPORT');
  }
}

function required<T>(applier: T | undefined, kind: string): T {
  if (!applier)
    throw new Error(`Nothing has registered to apply ${kind} requests`);
  return applier;
}
