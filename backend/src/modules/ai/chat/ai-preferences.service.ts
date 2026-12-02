import { Injectable } from '@nestjs/common';
import type { Actor } from '../../../common/rbac.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { AiUserDb } from '../shared/ai-user-db.service.js';
import type { AiPreferencesDto } from './ai-chat.dto.js';
import { readPreferences, savePreferences } from './ai-chat.queries.js';

/** Decided 30/11/2026: the user's own assistant preferences (suggestions, learning). */
@Injectable()
export class AiPreferencesService {
  constructor(
    private readonly userDb: AiUserDb,
    private readonly audit: AuditService,
  ) {}

  get(actor: Actor) {
    return this.userDb.run(actor, async (db) => {
      const row = await readPreferences(db, actor.id);
      return {
        suggestions: row?.suggestions ?? true,
        memory: row?.memory ?? true,
      };
    });
  }

  set(actor: Actor, dto: AiPreferencesDto) {
    return this.userDb.run(actor, async (db, scope) => {
      await savePreferences(db, scope.tenantId, actor.id, dto);
      await this.audit.record(
        {
          tenantId: scope.tenantId,
          userId: actor.id,
          action: AuditAction.Update,
          entity: 'ai_preferences',
          meta: { suggestions: dto.suggestions, memory: dto.memory },
        },
        db,
      );
    });
  }
}
