/** USER-10 + USER-16: what an account's MFA consists of, cleared together. */
export const MFA_CLEARED = {
  mfaEnabled: false,
  mfaSecret: null,
  mfaPendingSecret: null,
  mfaRecoveryCodes: null,
  mfaLastStep: null,
  mfaEnabledAt: null,
} as const;
