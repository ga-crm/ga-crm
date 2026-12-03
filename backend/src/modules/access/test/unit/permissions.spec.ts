import { Permission, Role } from '../../../../common/rbac.js';
import {
  DEFAULT_GRANTS,
  resolvePermissions,
} from '../../permissions/permissions.rules.js';
import { hasClientBook } from '../../privacy/contact-privacy.rules.js';
import { resolveReach } from '../../reach/reach.rules.js';

describe('access rules', () => {
  it('SCOPE-1: reach follows the widest role', () => {
    expect(resolveReach([Role.GAD, Role.BM])).toBe('TENANT');
    expect(resolveReach([Role.FC, Role.UM])).toBe('DOWNLINE');
    expect(resolveReach([Role.FC])).toBe('OWN');
    expect(resolveReach([Role.Admin])).toBe('NONE');
  });

  it('section 4.2: GA_HEAD always holds every permission, even with empty grants', () => {
    const empty = { ADMIN: [], GAD: [], BM: [], UM: [], FC: [] };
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

  it('PERM-2: default grants match the catalogue', () => {
    expect(DEFAULT_GRANTS.ADMIN).toContain(Permission.UsersManage);
    // Decided 26/11/2026: Admin took over Marketing's work
    expect(DEFAULT_GRANTS.ADMIN).toEqual(
      expect.arrayContaining([
        Permission.LeadsManage,
        Permission.CampaignsManage,
        Permission.ReportsViewAll,
        Permission.ImportsTenantWide,
      ]),
    );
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
    expect(resolveReach([Role.Admin])).toBe('NONE');
    expect(hasClientBook({ roles: [Role.FC], agentCode: '00100005' })).toBe(
      true,
    );
    expect(hasClientBook({ roles: [Role.FC] })).toBe(false);
  });

  it('decided 29/11/2026: Admin uses the AI assistant by default, like the other agents', () => {
    for (const role of [Role.Admin, Role.BM, Role.UM, Role.FC] as const)
      expect(DEFAULT_GRANTS[role]).toContain(Permission.AiUse);
    // Setting the assistant up stays with the director
    expect(DEFAULT_GRANTS[Role.Admin]).not.toContain(Permission.AiManage);
  });
});
