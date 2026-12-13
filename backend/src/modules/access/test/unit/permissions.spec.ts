import { Permission, Role } from '../../../../common/rbac.js';
import {
  DEFAULT_GRANTS,
  DIRECTOR_ONLY_PERMISSIONS,
  directsGa,
  resolvePermissions,
  runsGa,
} from '../../permissions/permissions.rules.js';
import { hasClientBook } from '../../privacy/contact-privacy.rules.js';
import { resolveReach } from '../../reach/reach.rules.js';

describe('access rules', () => {
  it('SCOPE-1: reach follows the widest role', () => {
    expect(resolveReach([Role.GAD, Role.BM])).toBe('TENANT');
    expect(resolveReach([Role.FC, Role.UM])).toBe('DOWNLINE');
    expect(resolveReach([Role.FC])).toBe('OWN');
    // Decided 04/12/2026: Admin sees the GA as the director does
    expect(resolveReach([Role.Admin])).toBe('TENANT');
  });

  it('section 4.2: GA_HEAD always holds every permission, even with empty grants', () => {
    const empty = { BM: [], UM: [], FC: [] };
    expect(resolvePermissions([Role.GAD], empty)).toEqual(
      Object.values(Permission),
    );
  });

  it('ROLE-1: permissions are the union of all roles', () => {
    const permissions = resolvePermissions(
      [Role.FC, Role.Admin],
      DEFAULT_GRANTS,
    );
    expect(permissions).toContain(Permission.AiUse);
    expect(permissions).toContain(Permission.UsersManage);
  });

  it('decided 04/12/2026: Admin holds what the director holds but the director-only setups, whatever the grants', () => {
    const empty = { BM: [], UM: [], FC: [] };
    const admin = resolvePermissions([Role.Admin], empty);
    expect(admin).toEqual(
      Object.values(Permission).filter(
        (permission) => !DIRECTOR_ONLY_PERMISSIONS.includes(permission),
      ),
    );
    expect(admin).not.toContain(Permission.AiManage);
    expect(runsGa({ roles: [Role.Admin] })).toBe(true);
    expect(runsGa({ roles: [Role.GAD] })).toBe(true);
    expect(runsGa({ roles: [Role.BM] })).toBe(false);
    // The product catalogue and the GA settings stay with the director
    expect(directsGa({ roles: [Role.Admin] })).toBe(false);
    expect(directsGa({ roles: [Role.GAD] })).toBe(true);
  });

  it('decided 13/12/2026: what opens the whole GA stays with the GA director and Admin, whatever the grants', () => {
    const wide = [
      Permission.UsersManage,
      Permission.LeadsManage,
      Permission.ReportsViewAll,
      Permission.ImportsViewAll,
      Permission.ImportsTenantWide,
      Permission.AgentsEditTree,
    ];
    const granted = { BM: wide, UM: wide, FC: [...wide, Permission.AuditView] };
    for (const role of [Role.BM, Role.UM, Role.FC]) {
      const held = resolvePermissions([role], granted);
      for (const permission of wide) expect(held).not.toContain(permission);
    }
    expect(resolvePermissions([Role.FC], granted)).toContain(
      Permission.AuditView,
    );
    for (const role of [Role.GAD, Role.Admin])
      for (const permission of wide)
        expect(resolvePermissions([role], granted)).toContain(permission);
  });

  it('PERM-2: default grants match the catalogue', () => {
    // Decided 04/12/2026: Admin left the matrix, and line managers no longer assign leads
    expect(Object.keys(DEFAULT_GRANTS).sort()).toEqual(['BM', 'FC', 'UM']);
    expect(DEFAULT_GRANTS.BM).not.toContain(Permission.LeadsAssignLine);
    expect(DEFAULT_GRANTS.UM).not.toContain(Permission.LeadsAssignLine);
    expect(Object.keys(DEFAULT_GRANTS)).not.toContain('MARKETING');
    expect(DEFAULT_GRANTS.FC).toEqual([
      Permission.ImportsUpload,
      Permission.AiUse,
    ]);
    for (const grants of Object.values(DEFAULT_GRANTS)) {
      expect(grants).not.toContain(Permission.AuditView);
      expect(grants).not.toContain(Permission.AiManage);
    }
  });

  it('CUS-5 as decided 27/11/2026: every role sells, Admin included, whatever its tree reach', () => {
    expect(hasClientBook({ roles: [Role.GAD] })).toBe(true);
    expect(hasClientBook({ roles: [Role.Admin] })).toBe(true);
    expect(hasClientBook({ roles: [Role.FC], agentCode: '00100005' })).toBe(
      true,
    );
    expect(hasClientBook({ roles: [Role.FC] })).toBe(false);
  });

  it('decided 29/11/2026: Admin uses the AI assistant by default, like the other agents', () => {
    for (const role of [Role.BM, Role.UM, Role.FC] as const)
      expect(DEFAULT_GRANTS[role]).toContain(Permission.AiUse);
    // Setting the assistant up stays with the director
    expect(resolvePermissions([Role.Admin], DEFAULT_GRANTS)).toContain(
      Permission.AiUse,
    );
    expect(resolvePermissions([Role.Admin], DEFAULT_GRANTS)).not.toContain(
      Permission.AiManage,
    );
  });
});
