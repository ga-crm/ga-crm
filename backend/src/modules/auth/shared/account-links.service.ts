import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateToken, sha256 } from '../../../common/crypto.js';
import type { Env } from '../../../config/env.validation.js';
import { AccountLinksService } from '../../users/users.api.js';
import {
  deleteInvitations,
  insertInvitation,
} from '../invitations/invitations.queries.js';
import {
  deletePasswordResets,
  insertPasswordReset,
} from '../passwords/passwords.queries.js';
import { endSessions } from '../sign-in/sessions.queries.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // USER-3
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // USER-16

/**
 * The users module manages accounts but the invitations, reset links and sessions of an account
 * are this module's tables. Users declares what it needs (AccountLinks) and this registers it at
 * start-up, so users does not import auth (docs/kien-truc-backend.md, section 6.2).
 */
@Injectable()
export class AuthAccountLinksService implements OnModuleInit {
  constructor(
    private readonly links: AccountLinksService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit(): void {
    this.links.register({
      issueInvitation: async (scope, userId, createdBy, db) => {
        const token = generateToken();
        await insertInvitation(db, {
          tenantId: scope.tenantId,
          userId,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + INVITE_TTL_MS),
          createdBy: createdBy ?? null,
        });
        return `${this.config.get('APP_URL', { infer: true })}/invite/${token}`;
      },
      issuePasswordReset: async (scope, userId, createdBy, db) => {
        const token = generateToken();
        await deletePasswordResets(db, scope, userId);
        await insertPasswordReset(db, {
          tenantId: scope.tenantId,
          userId,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
          createdBy,
        });
        return `${this.config.get('APP_URL', { infer: true })}/reset-password/${token}`;
      },
      dropInvitations: (scope, userId, db) =>
        deleteInvitations(db, scope, userId),
      dropPasswordResets: (scope, userId, db) =>
        deletePasswordResets(db, scope, userId),
      endSessions: (userId, db) => endSessions(db, userId),
    });
  }
}
