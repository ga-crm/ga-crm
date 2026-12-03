/**
 * The face of the tenants module (docs/kien-truc-backend.md, section 6.1): what other modules may
 * use. Import from here, never from a file inside the module.
 */
export { TenantPermissionsService } from './permissions/tenant-permissions.service.js';
export { NO_LIMITS, limitsOf } from './plan-limits/plan-limits.rules.js';
export type { TenantLimits } from './plan-limits/plan-limits.rules.js';
export { PlanLimitsService } from './plan-limits/plan-limits.service.js';
export { SeatCountService } from './plan-limits/seat-count.service.js';
export type { SeatCounter } from './plan-limits/seat-count.service.js';
export { TenantRegistryService } from './registry/tenant-registry.service.js';
export {
  DEFAULT_QUIET_HOURS,
  inQuietHours,
  minutesOfDay,
  morningRoundDue,
  quietHoursOf,
  vietnamMinutes,
} from './settings/quiet-hours.rules.js';
export type { QuietHours } from './settings/quiet-hours.rules.js';
export { TenantSettingsService } from './settings/tenant-settings.service.js';
export { PERMISSIONS_VERSION } from './shared/permission-steps.constants.js';
export { DEFAULT_LEAD_RULES, TenantStatus } from './shared/tenant.entities.js';
export { TenantsModule } from './tenants.module.js';
export {
  activeTenantIds,
  actorTenant,
  publicFormTenant,
} from './shared/tenant-lookups.queries.js';
export type { ActorTenant } from './shared/tenant-lookups.queries.js';
