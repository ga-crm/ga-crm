import type { INestApplicationContext } from '@nestjs/common';
import { Role } from '../../src/common/rbac.js';
import { normalizeName } from '../../src/common/normalize.js';
import { PlatformDb } from '../../src/core/tenancy/platform-db.js';
import { TenantDb } from '../../src/core/tenancy/tenant-db.js';
import { LeadOptionsService } from '../../src/modules/leads/options/lead-options.service.js';
import { LeadOption } from '../../src/modules/leads/shared/lead.entities.js';
import { Product } from '../../src/modules/products/shared/product.entities.js';
import { AgentTreeService } from '../../src/modules/agents/tree/agent-tree.service.js';
import {
  AGENT_STATUSES,
  type AgentRank,
} from '../../src/modules/agents/shared/agent.constants.js';
import { Agent } from '../../src/modules/agents/shared/agent.entities.js';
import { Tenant } from '../../src/modules/tenants/shared/tenant.entities.js';
import { TenantRegistryService } from '../../src/modules/tenants/tenants.api.js';
import { UserLifecycleService } from '../../src/modules/users/lifecycle/user-lifecycle.service.js';
import { ownerDb } from './owner-db.js';

const HIERARCHY: {
  key: string;
  name: string;
  roles: Role[];
  agentSuffix: string;
  /** Who they report to, when not the one before them in this list */
  manager?: string;
}[] = [
  // Decided 27/11/2026: one GA director, who is also the agent at the top of the tree (SUM)
  { key: 'head', name: 'Giám đốc GA', roles: [Role.GAD], agentSuffix: '01' },
  // Decided 29/11/2026: every account has an agent code; Admin is FC right under the director
  {
    key: 'admin',
    name: 'Quản trị viên',
    roles: [Role.Admin],
    agentSuffix: '11',
    manager: 'head',
  },
  { key: 'bm', name: 'Trưởng ban', roles: [Role.BM], agentSuffix: '02' },
  {
    key: 'um',
    name: 'Trưởng nhóm',
    roles: [Role.UM, Role.FC],
    agentSuffix: '03',
  },
  { key: 'fc', name: 'Tư vấn viên', roles: [Role.FC], agentSuffix: '04' },
];

/** The lead sources a demo GA starts with (the showcase's leads use the same ones). */
export const DEMO_SOURCES = [
  'Facebook',
  'Zalo',
  'Giới thiệu',
  'Hội thảo',
  'Website',
];

const AGENT_RANK_BY_KEY: Record<string, AgentRank> = {
  head: 'SUM',
  // Decided 17/12/2026 (owner): the Admin has their own level, AD, right under the director
  admin: 'AD',
  bm: 'BM',
  um: 'UM',
  fc: 'FC',
};

/**
 * The demo GAs, one per region. `number` drives the e-mails (`head@ga1.gacrm.local`), agent codes
 * (`00100001`) and phones, so GA 1 and GA 2 stay the two GAs the tests compare (TEN-7).
 */
export const DEMO_TENANTS = [
  { number: 1, gaCode: 'GA-HN', name: 'Tổng đại lý khu vực Hà Nội' },
  { number: 2, gaCode: 'GA-HCM', name: 'Tổng đại lý khu vực Hồ Chí Minh' },
  { number: 3, gaCode: 'GA-MT', name: 'Tổng đại lý khu vực Miền Trung' },
  { number: 4, gaCode: 'GA-MN', name: 'Tổng đại lý khu vực Miền Nam' },
  { number: 5, gaCode: 'GA-MB', name: 'Tổng đại lý khu vực Miền Bắc' },
] as const;

export const demoEmail = (ga: number, key: string): string =>
  `${key}@ga${ga}.gacrm.local`;

/**
 * Decided 06/12/2026: whoever imports customer data owns it, unless the uploader has no agent code;
 * then a Success file keeps the agents it names and links no client to the uploader. Every demo
 * account has a code (decided 29/11/2026), so a test clears it for `run` and puts it back after.
 * The API reads the account on every request, so a signed-in session sees the change at once.
 */
export async function withoutAgentCode<T>(
  email: string,
  run: () => Promise<T>,
): Promise<T> {
  const {
    rows: [user],
  } = await ownerDb().query<{ agent_code: string }>(
    `UPDATE users u SET agent_code = NULL FROM users old
      WHERE u.id = old.id AND u.email = $1 RETURNING old.agent_code`,
    [email],
  );
  if (!user?.agent_code) throw new Error(`${email} has no agent code to clear`);
  try {
    return await run();
  } finally {
    await ownerDb().query(`UPDATE users SET agent_code = $2 WHERE email = $1`, [
      email,
      user.agent_code,
    ]);
  }
}

/**
 * TENANT-5: a demo product catalogue. The first three keep the codes of the programmes GAs started
 * with (PRG-2), so policies entered before the catalogue existed link to it; the others are named
 * after DLVN products the project owner showed, with made-up demo codes, not DLVN's real ones.
 */
export const DEMO_PRODUCTS = [
  {
    productCode: 'AN_TAM_SONG_HANH',
    productName: 'An Tâm Song Hành',
    productRole: 'Chính',
    category: 'Nhân thọ',
  },
  {
    productCode: 'BH_CHAM_SOC_SUC_KHOE',
    productName: 'BH Chăm Sóc Sức Khoẻ',
    productRole: 'Bổ trợ',
    category: 'Sức khỏe',
  },
  {
    productCode: 'BH_TAI_NAN_CAO_CAP',
    productName: 'BH Tai Nạn Cao Cấp',
    productRole: 'Bổ trợ',
    category: 'Tai nạn',
  },
  {
    productCode: 'DEMO-ULP-01',
    productName: 'Sản phẩm bảo hiểm Liên kết đơn vị An Phát Đầu Tư Thịnh Vượng',
    productRole: 'Chính',
    category: 'Liên kết đơn vị',
  },
  {
    productCode: 'DEMO-HC-01',
    productName:
      'Bảo Hiểm Chăm Sóc Sức Khỏe Toàn Cầu 24/7 - Quyền lợi điều trị Nội trú Cao cấp - Đồng chi trả 30%',
    productRole: 'Bổ trợ',
    category: 'Sức khỏe',
  },
  {
    productCode: 'DEMO-HC-02',
    productName:
      'Bảo Hiểm Chăm Sóc Sức Khỏe Toàn Cầu 24/7 - Quyền lợi điều trị Ngoại trú Phổ thông',
    productRole: 'Bổ trợ',
    category: 'Sức khỏe',
  },
  {
    productCode: 'DEMO-HOSP-01',
    productName: 'Bảo Hiểm Hỗ Trợ Viện Phí',
    productRole: 'Bổ trợ',
    category: 'Sức khỏe',
  },
] as const;

/** Section 27.2 fixture: the regional GAs, each with a full hierarchy. Skips a GA that already exists. */
/** A GA to fill: a demo one, or an existing GA whose accounts have other addresses. */
export interface DemoGa {
  number: number;
  gaCode: string;
  name: string;
  email?: (key: string) => string;
}

export async function seedDemoData(
  app: INestApplicationContext,
  password: string,
  targets: readonly DemoGa[] = DEMO_TENANTS,
): Promise<string[]> {
  const tenants = app.get(TenantRegistryService);
  const users = app.get(UserLifecycleService);
  const agents = app.get(AgentTreeService);
  const leadOptions = app.get(LeadOptionsService);
  const tenantDb = app.get(TenantDb);
  const platformDb = app.get(PlatformDb);
  const created: string[] = [];

  // TENANT-5: the shared catalogue, added once (products the platform already has stay as they are)
  await platformDb.run('platform-console', async (db) => {
    const now = new Date();
    await db
      .createQueryBuilder()
      .insert()
      .into(Product)
      .values(
        DEMO_PRODUCTS.map((product) => ({
          ...product,
          nameNorm: normalizeName(product.productName),
          ruleStatus: 'DRAFT' as const,
          active: true,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .orIgnore()
      .execute();
  });

  for (const { number, gaCode, name, email: emailOf } of targets) {
    const code = (suffix: string) => `00${number}000${suffix}`;
    const emailFor = (key: string) => emailOf?.(key) ?? demoEmail(number, key);
    const existing = await platformDb.run('platform-console', (db) =>
      db.getRepository(Tenant).findOneBy({ gaCode }),
    );
    const tenant =
      existing ??
      (await platformDb.run('platform-console', (db) =>
        tenants.create({ gaCode, name }, db),
      ));

    // AGT-2: each agent role reports to the one above it. A GA with a tree is left alone.
    const spine = HIERARCHY.filter((person) => !person.manager);
    const suffixOf = (key: string) =>
      HIERARCHY.find((person) => person.key === key)!.agentSuffix;
    const rows = HIERARCHY.map((person) => {
      const index = spine.indexOf(person);
      const manager = person.manager
        ? code(suffixOf(person.manager))
        : index > 0
          ? code(spine[index - 1].agentSuffix)
          : null;
      return {
        agentCode: code(person.agentSuffix),
        name: `${person.name} ${number}`,
        rank: AGENT_RANK_BY_KEY[person.key],
        status: AGENT_STATUSES[0],
        startDate: '2024-01-01',
        managerCode: manager,
      };
    });
    // Only the codes the GA does not have yet: an existing tree stays as it is
    await tenantDb.run({ tenantId: tenant.id }, async (db) => {
      const repo = db.getRepository(Agent);
      const known = new Set(
        (await repo.findBy({ tenantId: tenant.id })).map(
          (agent) => agent.agentCode,
        ),
      );
      const missing = rows.filter((row) => !known.has(row.agentCode));
      if (missing.length === 0) return;
      await repo.insert(
        missing.map((row) => ({
          ...row,
          tenantId: tenant.id,
          nameNorm: normalizeName(row.name),
        })),
      );
      await agents.rebuildTree({ tenantId: tenant.id }, db);
    });
    // Decided 29/11/2026: lead forms only pick sources the GA director added, so a demo GA starts
    // with a few (as a director would add them on "Nguồn gốc lead"). Known ones are left alone.
    // Not default ones, as the values older lead files added are.
    await tenantDb.run({ tenantId: tenant.id }, async (db) => {
      const known = await leadOptions.list({ tenantId: tenant.id }, db);
      await db
        .getRepository(LeadOption)
        .createQueryBuilder()
        .insert()
        .values(
          DEMO_SOURCES.map((label, index) => ({
            tenantId: tenant.id,
            kind: 'source' as const,
            code: label,
            label,
            labelNorm: normalizeName(label),
            sortOrder: known.length + index + 1,
          })),
        )
        .orIgnore()
        .execute();
    });
    for (const { key, name: userName, roles, agentSuffix } of HIERARCHY) {
      const email = emailFor(key);
      // An existing GA keeps the accounts it has (its director, a code already in use)
      if (existing) {
        const taken = await tenantDb.run(
          { tenantId: tenant.id },
          (db) =>
            db.query(
              `SELECT 1 FROM users WHERE tenant_id = $1 AND status <> 'ARCHIVED'
                AND (email = $2 OR agent_code = $3)`,
              [tenant.id, email, code(agentSuffix)],
            ) as Promise<unknown[]>,
        );
        if (taken.length > 0) continue;
      }
      await users.createActive(tenant.id, {
        email,
        name: `${userName} ${number}`,
        roles,
        agentCode: code(agentSuffix),
        password,
      });
      created.push(email);
    }
  }
  return created;
}
