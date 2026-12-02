import { AI_PROVIDERS } from '../adapters/ai-providers.constants.js';
import type { AiTier } from '../adapters/ai-providers.constants.js';

export interface ModelRef {
  provider: string;
  model: string;
}

/** AI-15: where the key of a call comes from. */
export type KeySource = 'GA' | 'PLATFORM' | null;

/** AI-11: the first provider's suggested models, until the GA chooses. */
export const defaultTiers = (): Record<AiTier, ModelRef> => {
  const first = AI_PROVIDERS[0];
  return {
    FAST: { provider: first.id, model: first.suggested.FAST },
    BALANCED: { provider: first.id, model: first.suggested.BALANCED },
    DEEP: { provider: first.id, model: first.suggested.DEEP },
  };
};
