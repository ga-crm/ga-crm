import { Permission } from '../../../common/rbac.js';

/**
 * Test 11 + PERM-2: each permission added after GAs exist, with the roles it reaches by default.
 * Every GA below a step's version gets that step once; its own choices afterwards stand.
 */
export const PERMISSION_STEPS: {
  version: number;
  permission: Permission;
  roles: string[];
}[] = [
  // Decided 04/12/2026: both steps grant nothing any more. Admin left the matrix (it holds every
  // permission but the director's own setups) and line managers no longer assign leads, so a GA
  // still below version 2 only has its version raised (migration AdminRunsGa1767024000000).
  { version: 1, permission: Permission.CatalogManage, roles: [] },
  { version: 2, permission: Permission.LeadsAssignLine, roles: [] },
];

/** Raised each time a permission joins DEFAULT_GRANTS; see TenantPermissionsService.onModuleInit. */
export const PERMISSIONS_VERSION = PERMISSION_STEPS.at(-1)!.version;
