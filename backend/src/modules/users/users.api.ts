/**
 * The face of the users module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export {
  ListUsersQueryDto,
  UsersPageDto,
} from './directory/user-directory.dto.js';
export { UserDirectoryService } from './directory/user-directory.service.js';
export { toUserDto } from './directory/user.view.js';
export { InviteUrlDto } from './invitations/user-invitations.dto.js';
export { UserInvitationsService } from './invitations/user-invitations.service.js';
export { UserDepartureService } from './lifecycle/user-departure.service.js';
export type { CountsByCode } from './lifecycle/user-departure.service.js';
export { UserLifecycleService } from './lifecycle/user-lifecycle.service.js';
export { AccountLinksService } from './shared/account-links.service.js';
export type { AccountLinks } from './shared/account-links.service.js';
export { MFA_CLEARED } from './shared/user.constants.js';
export {
  activateUser,
  activeAccountEmail,
  clearMfa,
  devAccounts,
  findMfaUser,
  findMfaUserOfTenant,
  invitee,
  markSignedIn,
  ownPassword,
  setOwnPassword,
  setPendingSecret,
  setRecoveryCodes,
  setResetPassword,
  signInAccount,
  spendMfaCode,
  stampSignIn,
  turnOnMfa,
  updateOwnProfile,
} from './shared/user-account.queries.js';
export type {
  AccountRow,
  DevAccount,
  MfaUser,
} from './shared/user-account.queries.js';
export {
  activeUser,
  activeUserIdsWithRoles,
  activeUsers,
  activeUsersByName,
  colleagues,
  countActiveUsers,
  memberNumbers,
  memberNumbersOf,
  platformAdminExists,
  saveLastSeen,
  storedLastSeen,
  tenantUserStats,
  userExists,
  userNames,
  userStatuses,
} from './shared/user-lookups.queries.js';
export type {
  ActiveUserRow,
  TenantUserStats,
} from './shared/user-lookups.queries.js';
export { UserStatus } from './shared/user.entities.js';
export type { User } from './shared/user.entities.js';
export { avatarStamp, avatarStamps } from './avatar/user-avatar.queries.js';
export { UsersModule } from './users.module.js';
