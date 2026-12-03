import { HttpStatus, Injectable } from '@nestjs/common';
import { hashPassword, sha256 } from '../../../common/crypto.js';
import { ApiException, ErrorCode } from '../../../common/errors.js';
import { assertStrongPassword } from '../../../common/password-policy.js';
import { PlatformDb } from '../../../core/tenancy/platform-db.js';
import { AuditAction, AuditService } from '../../audit/audit.api.js';
import { NotificationsService } from '../../notifications/notifications.api.js';
import { SessionsService } from '../sign-in/sessions.service.js';
import type { SessionResult } from '../sign-in/sessions.service.js';
import type { AcceptInviteDto, InviteInfoDto } from './invitations.dto.js';
import { activateUser, invitee } from '../../users/users.api.js';
import { acceptInvitation, liveInvitationUser } from './invitations.queries.js';

/** USER-3, USER-4: opening and accepting an invitation. */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly audit: AuditService,
    private readonly sessions: SessionsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** USER-4 */
  async getInvite(token: string): Promise<InviteInfoDto> {
    const invite = await this.platformDb.run('invite', async (db) => {
      const userId = await liveInvitationUser(db, sha256(token));
      return userId ? invitee(db, userId) : undefined;
    });
    if (!invite)
      throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.InviteInvalid);
    return {
      email: invite.email,
      name: invite.name,
      tenantName: invite.tenant_name,
    };
  }

  /** USER-4: single use; activates the account and signs the user in. */
  async acceptInvite(dto: AcceptInviteDto): Promise<SessionResult> {
    // Hashing is expensive, so a made-up token must not get that far
    await this.getInvite(dto.token);
    assertStrongPassword(dto.password);
    const passwordHash = await hashPassword(dto.password);

    const { userId, token } = await this.platformDb.run(
      'invite',
      async (db) => {
        const invitation = await acceptInvitation(db, sha256(dto.token));
        if (!invitation)
          throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.InviteInvalid);

        const activated = await activateUser(
          db,
          invitation.user_id,
          passwordHash,
        );
        if (!activated)
          throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.InviteInvalid);
        // Throwing rolls the transaction back, so the invite stays usable for a better password
        assertStrongPassword(dto.password, activated);

        const created = await this.sessions.createSession(activated, db);
        await this.audit.record(
          {
            tenantId: activated.tenant_id,
            userId: activated.id,
            action: AuditAction.Login,
            entity: 'session',
            meta: { via: 'invite' },
          },
          db,
        );
        // NTF-2: the person who sent the invite hears it was accepted (same GA only)
        if (invitation.created_by && activated.tenant_id)
          await this.notifications.notifyLater(
            { tenantId: activated.tenant_id },
            [invitation.created_by],
            {
              type: 'INVITE_ACCEPTED',
              data: { userId: activated.id },
              link: '/users',
            },
            db,
          );
        return { userId: activated.id, token: created };
      },
    );

    const actor = await this.sessions.loadActor(userId);
    if (!actor)
      throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.InviteInvalid);
    return { actor, token };
  }
}
