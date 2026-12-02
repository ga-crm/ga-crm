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
  { version: 1, permission: Permission.CatalogManage, roles: ['ADMIN'] },
  { version: 2, permission: Permission.LeadsAssignLine, roles: ['BM', 'UM'] },
];

/** Raised each time a permission joins DEFAULT_GRANTS; see TenantPermissionsService.onModuleInit. */
export const PERMISSIONS_VERSION = PERMISSION_STEPS.at(-1)!.version;
