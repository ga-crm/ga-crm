import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';
import { addCounts } from './agent-removal.rules.js';

/**
 * Why an agent code hands over its work: the agent left the tree (decided 09/12/2026), or an account
 * was given another code and its work follows it (decided 13/12/2026).
 */
export type HandOverReason = 'agent_removed' | 'code_changed';

/** What one step of handing over an agent code's work works on, inside the caller's transaction. */
export interface AgentRemoval {
  scope: Scope;
  actor: Actor;
  /** The code giving up its work. */
  code: string;
  /** The code taking it: the GA director's, or the account's new code. */
  toCode: string;
  reason: HandOverReason;
  now: Date;
  db: EntityManager;
}

/**
 * One module's part of handing over an agent code's work: leads, clients, tasks, requests and
 * accounts live in modules that call this one, so each registers its step at start-up
 * (docs/kien-truc-backend.md, section 6.2). `count` says what would move, for the confirmation;
 * `move` moves it and returns the same counts.
 */
export interface AgentRemovalStep {
  /** Lower first: leads move before clients, whose links follow the leads (LEAD-32). */
  order: number;
  /** Runs only when the agent leaves the tree (the accounts step). */
  removalOnly?: boolean;
  count(
    db: EntityManager,
    scope: Scope,
    code: string,
    reason: HandOverReason,
  ): Promise<Record<string, number>>;
  move(removal: AgentRemoval): Promise<Record<string, number>>;
}

/** Decided 09/12/2026 (owner): the steps of removing an agent, registered by the modules that own the data. */
@Injectable()
export class AgentRemovalStepsService {
  private readonly steps: AgentRemovalStep[] = [];

  register(step: AgentRemovalStep): void {
    this.steps.push(step);
    this.steps.sort((a, b) => a.order - b.order);
  }

  all(): readonly AgentRemovalStep[] {
    return this.steps;
  }

  /** Decided 13/12/2026 (owner): what moves when an account's code changes, for the confirmation. */
  async codeChangeCounts(
    db: EntityManager,
    scope: Scope,
    code: string,
  ): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const step of this.steps)
      if (!step.removalOnly)
        addCounts(counts, await step.count(db, scope, code, 'code_changed'));
    return counts;
  }

  /**
   * Decided 13/12/2026 (owner): when an account's agent code changes, the leads, clients, policies,
   * applications, tasks and pending requests under the old code move to the new one, so the person
   * keeps their work. Runs in the caller's transaction; the account itself is left alone.
   */
  async moveForCodeChange(
    change: Omit<AgentRemoval, 'reason'>,
  ): Promise<Record<string, number>> {
    const moved: Record<string, number> = {};
    for (const step of this.steps)
      if (!step.removalOnly)
        addCounts(
          moved,
          await step.move({ ...change, reason: 'code_changed' }),
        );
    return moved;
  }
}
