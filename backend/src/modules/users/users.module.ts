import { Module } from '@nestjs/common';
import { TenantsModule } from '../tenants/tenants.api.js';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { AgentsModule } from '../agents/agents.api.js';
import { UsersController } from './directory/users.controller.js';
import { UserDirectoryService } from './directory/user-directory.service.js';
import { UserInvitationsController } from './invitations/user-invitations.controller.js';
import { UserInvitationsService } from './invitations/user-invitations.service.js';
import { UserLifecycleController } from './lifecycle/user-lifecycle.controller.js';
import { UserDepartureService } from './lifecycle/user-departure.service.js';
import { UserLifecycleService } from './lifecycle/user-lifecycle.service.js';
import { RemovedAgentAccountsService } from './lifecycle/removed-agent-accounts.service.js';
import { UserPasswordsController } from './passwords/user-passwords.controller.js';
import { UserPasswordsService } from './passwords/user-passwords.service.js';
import { UserProfileController } from './profile/user-profile.controller.js';
import { UserProfileService } from './profile/user-profile.service.js';
import { AccountLinksService } from './shared/account-links.service.js';
import { UserHooksService } from './shared/user-hooks.service.js';
import { UserAvatarController } from './avatar/user-avatar.controller.js';
import { UserAvatarService } from './avatar/user-avatar.service.js';

@Module({
  imports: [TenantsModule, NotificationsModule, AgentsModule],
  // Static paths (POST /users/invite) before the :id ones
  controllers: [
    UserInvitationsController,
    UserAvatarController,
    UsersController,
    UserProfileController,
    UserLifecycleController,
    UserPasswordsController,
  ],
  providers: [
    AccountLinksService,
    UserDepartureService,
    UserHooksService,
    UserDirectoryService,
    UserInvitationsService,
    UserProfileService,
    UserLifecycleService,
    RemovedAgentAccountsService,
    UserPasswordsService,
    UserAvatarService,
  ],
  exports: [
    UserDirectoryService,
    UserInvitationsService,
    UserLifecycleService,
    AccountLinksService,
    UserDepartureService,
  ],
})
export class UsersModule {}
