/** Section 5.2: users (not archived), AI tokens a month, storage in MB. null = no limit. */
export interface TenantLimits {
  maxUsers: number | null;
  aiTokensPerMonth: number | null;
  storageMb: number | null;
}

export const NO_LIMITS: TenantLimits = {
  maxUsers: null,
  aiTokensPerMonth: null,
  storageMb: null,
};

export const limitsOf = (tenant: TenantLimits): TenantLimits => ({
  maxUsers: tenant.maxUsers,
  aiTokensPerMonth: tenant.aiTokensPerMonth,
  storageMb: tenant.storageMb,
});
