import { Module } from '@nestjs/common';
import { PermissionsController } from './permissions/permissions.controller.js';
import { TenantPermissionsService } from './permissions/tenant-permissions.service.js';
import { PlanLimitsService } from './plan-limits/plan-limits.service.js';
import { SeatCountService } from './plan-limits/seat-count.service.js';
import { TenantRegistryService } from './registry/tenant-registry.service.js';
import { SettingsController } from './settings/settings.controller.js';
import { TenantSettingsService } from './settings/tenant-settings.service.js';

@Module({
  controllers: [SettingsController, PermissionsController],
  providers: [
    TenantRegistryService,
    TenantSettingsService,
    PlanLimitsService,
    SeatCountService,
    TenantPermissionsService,
  ],
  exports: [
    TenantRegistryService,
    TenantSettingsService,
    PlanLimitsService,
    SeatCountService,
  ],
})
export class TenantsModule {}
