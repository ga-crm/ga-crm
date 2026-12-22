import { Module } from '@nestjs/common';
import { TenantsModule } from '../tenants/tenants.api.js';
import { NotificationsModule } from '../notifications/notifications.api.js';
import { UsersModule } from '../users/users.api.js';
import { DevSwitchController } from './dev-switch/dev-switch.controller.js';
import { DevSwitchService } from './dev-switch/dev-switch.service.js';
import { HubSignInController } from './hub-sign-in/hub-sign-in.controller.js';
import { HubSignInService } from './hub-sign-in/hub-sign-in.service.js';
import { InvitesController } from './invitations/invitations.controller.js';
import { InvitationsService } from './invitations/invitations.service.js';
import { MeController } from './me/me.controller.js';
import { MeService } from './me/me.service.js';
import { MfaAdminController, MfaController } from './mfa/mfa.controller.js';
import { MfaService } from './mfa/mfa.service.js';
import { PasswordsController } from './passwords/passwords.controller.js';
import { PasswordsService } from './passwords/passwords.service.js';
import { AuthAccountLinksService } from './shared/account-links.service.js';
import { LoginGuardService } from './sign-in/login-guard.service.js';
import { MfaSwitchService } from './sign-in/mfa-switch.service.js';
import { SessionsService } from './sign-in/sessions.service.js';
import { AuthController } from './sign-in/sign-in.controller.js';
import { SignInService } from './sign-in/sign-in.service.js';
import { SocketSessionService } from './sign-in/socket-session.service.js';

@Module({
  imports: [TenantsModule, UsersModule, NotificationsModule],
  controllers: [
    AuthController,
    PasswordsController,
    MeController,
    InvitesController,
    MfaController,
    DevSwitchController,
    MfaAdminController,
    HubSignInController,
  ],
  providers: [
    SessionsService,
    SignInService,
    PasswordsService,
    InvitationsService,
    DevSwitchService,
    LoginGuardService,
    MeService,
    MfaService,
    SocketSessionService,
    AuthAccountLinksService,
    MfaSwitchService,
    HubSignInService,
  ],
  exports: [SessionsService, MfaService, MfaSwitchService],
})
export class AuthModule {}
