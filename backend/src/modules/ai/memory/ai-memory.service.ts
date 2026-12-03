import { HttpStatus, Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ApiException, ErrorCode, notFound } from '../../../common/errors.js';
import { isId } from '../../../common/pagination.js';
import type { Actor, Scope } from '../../../common/rbac.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { UserDepartureService } from '../../users/users.api.js';
import { readPreferences } from '../chat/ai-chat.queries.js';
import { AiUserDb } from '../shared/ai-user-db.service.js';
import {
  deleteAllMemories,
  deleteMemory,
  forgetAiMemories,
  insertMemory,
  memoriesOf,
  rewriteMemory,
} from './ai-memory.queries.js';
import type { MemoryRow } from './ai-memory.queries.js';
import { MAX_MEMORIES, safeMemory } from './ai-memory.rules.js';
import type { MemoryKind } from './ai-memory.rules.js';

export type { MemoryRow } from './ai-memory.queries.js';

/**
 * Slice 7e (decided 30/11/2026): what the assistant remembers about its user, which the user sees,
 * edits and deletes. Everything runs as the user: memories are theirs alone (AI-7).
 */
@Injectable()
export class AiMemoryService implements OnModuleInit {
  constructor(
    private readonly userDb: AiUserDb,
    private readonly audit: AuditService,
    private readonly departure: UserDepartureService,
  ) {}

  /** An archived account takes its memories with it; users archives, so it asks here (6.2). */
  onModuleInit(): void {
    this.departure.onForget(forgetAiMemories);
  }

  /** The user's memories, newest first; `db` must already be pinned to the user. */
  rows(db: EntityManager, userId: string): Promise<MemoryRow[]> {
    return memoriesOf(db, userId);
  }

  /** GET /ai/memories: what the assistant remembers, and whether it is learning. */
  list(actor: Actor) {
    return this.userDb.run(actor, async (db) => {
      const preference = await readPreferences(db, actor.id);
      return {
        learning: preference?.memory ?? true,
        max: MAX_MEMORIES,
        items: await memoriesOf(db, actor.id),
      };
    });
  }

  private assertSafe(content: string): void {
    if (!safeMemory(content))
      throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.AiMemoryUnsafe);
  }

  /** Audits a change to a memory; rule 4: never the memory's text. */
  record(
    db: EntityManager,
    scope: Scope,
    actor: Actor,
    action: AuditAction,
    id: string | null,
    meta: Record<string, unknown>,
  ) {
    return this.audit.record(
      {
        tenantId: scope.tenantId,
        userId: actor.id,
        action,
        entity: 'ai_memory',
        ...(id ? { entityId: id } : {}),
        meta,
      },
      db,
    );
  }

  /** POST /ai/memories: the user tells the assistant something to remember. */
  add(actor: Actor, kind: MemoryKind, content: string) {
    const text = content.trim();
    this.assertSafe(text);
    return this.userDb.run(actor, async (db, scope) => {
      if ((await memoriesOf(db, actor.id)).length >= MAX_MEMORIES)
        throw new ApiException(HttpStatus.CONFLICT, ErrorCode.AiMemoryFull);
      const id = await insertMemory(db, {
        tenantId: scope.tenantId,
        userId: actor.id,
        kind,
        content: text,
        source: 'USER',
      });
      await this.record(db, scope, actor, AuditAction.Create, id, {
        kind,
        by: 'USER',
      });
      return { id };
    });
  }

  /** PATCH /ai/memories/{id}: the user corrects a memory. */
  update(actor: Actor, id: string, kind: MemoryKind, content: string) {
    if (!isId(id)) throw notFound();
    const text = content.trim();
    this.assertSafe(text);
    return this.userDb.run(actor, async (db, scope) => {
      if (!(await rewriteMemory(db, actor.id, id, kind, text)))
        throw notFound();
      await this.record(db, scope, actor, AuditAction.Update, id, {
        kind,
        by: 'USER',
      });
    });
  }

  /** DELETE /ai/memories/{id} */
  remove(actor: Actor, id: string) {
    if (!isId(id)) throw notFound();
    return this.userDb.run(actor, async (db, scope) => {
      if (!(await deleteMemory(db, actor.id, id))) throw notFound();
      await this.record(db, scope, actor, AuditAction.Delete, id, {
        by: 'USER',
      });
    });
  }

  /** DELETE /ai/memories: forget everything (decided 30/11/2026, Q-M3). */
  removeAll(actor: Actor) {
    return this.userDb.run(actor, async (db, scope) => {
      const deleted = await deleteAllMemories(db, actor.id);
      if (deleted > 0)
        await this.record(db, scope, actor, AuditAction.Delete, null, {
          by: 'USER',
          all: true,
          count: deleted,
        });
      return { deleted };
    });
  }
}
