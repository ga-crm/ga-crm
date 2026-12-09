import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Actor, Scope } from '../../../common/rbac.js';

/** What one step of removing an agent works on, inside the removal's transaction. */
export interface AgentRemoval {
  scope: Scope;
  actor: Actor;
  /** The agent leaving the tree. */
  code: string;
  /** The GA director's agent code, who takes their customers. */
  directorCode: string;
  now: Date;
  db: EntityManager;
}

/**
 * One module's part of removing an agent: leads, clients, tasks, requests and accounts live in
 * modules that call this one, so each registers its step at start-up (docs/kien-truc-backend.md,
 * section 6.2). `count` says what would move, for the confirmation; `move` moves it and returns the
 * same counts.
 */
export interface AgentRemovalStep {
  /** Lower first: leads move before clients, whose links follow the leads (LEAD-32). */
  order: number;
  count(
    db: EntityManager,
    scope: Scope,
    code: string,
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
}
