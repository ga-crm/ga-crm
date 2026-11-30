/**
 * AI-14: the provider registry. Each entry names the LangChain integration that reaches the
 * provider, the base URL of its OpenAI-compatible endpoint (used to list models, AI-17) and what
 * the platform lets it receive. A new provider is one more entry here plus, for a new integration,
 * one branch in `ai-chat-models.ts`.
 *
 * Model suggestions and quirks checked against each provider's official docs on 30/11/2026
 * (docs/research/tro-ly-ai-ca-nhan-langchain.md, section 3).
 */
export const AI_PROVIDERS = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    // Native Gemini API through ChatGoogle: exact cache and thinking counts, thought signatures
    // kept across tool rounds (the OpenAI-compatible endpoint documents neither)
    integration: 'google',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    platformKeyEnv: 'AI_PLATFORM_KEY_GEMINI',
    // Decided 30/11/2026 (Q-M8): customer data may go, pseudonymised (AI-19)
    crmData: true,
    // AI-17: fallback suggestions when the live list cannot be read. gemini-3.5-flash now routes
    // to a newer model, so BALANCED names the current one.
    suggested: {
      FAST: 'gemini-3.5-flash-lite',
      BALANCED: 'gemini-3.8-flash',
      DEEP: 'gemini-3.1-pro-preview',
    },
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    integration: 'deepseek',
    baseUrl: 'https://api.deepseek.com',
    platformKeyEnv: 'AI_PLATFORM_KEY_DEEPSEEK',
    // Decided 30/11/2026 (Q-M7): data is kept in mainland China and may train models, so no CRM
    // data and no CRM tools ever reach it. This also avoids DeepSeek's rule that tool rounds
    // resend every earlier `reasoning_content`, which LangChain does not do.
    crmData: false,
    // deepseek-v4-flash is retired and served as deepseek-flash
    suggested: {
      FAST: 'deepseek-flash',
      BALANCED: 'deepseek-flash',
      DEEP: 'deepseek-v4-pro',
    },
  },
  {
    id: 'qwen',
    label: 'Qwen (Alibaba Cloud quốc tế)',
    // No official LangChain JS class for Qwen; its OpenAI-compatible endpoint through ChatOpenAI
    integration: 'openai',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    platformKeyEnv: 'AI_PLATFORM_KEY_QWEN',
    crmData: true,
    suggested: {
      FAST: 'qwen3.8-flash',
      BALANCED: 'qwen3.7-plus',
      DEEP: 'qwen4-max',
    },
    // AI-17: Qwen documents no `/models` on its compatible endpoint, so this list stands in
    // when the live list is missing
    knownModels: [
      'qwen3.8-flash',
      'qwen3.7-plus',
      'qwen4-max',
      'qwen-flash',
      'qwen-plus',
      'qwen-max',
    ],
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    // Native Messages API through ChatAnthropic (official Anthropic SDK underneath)
    integration: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    platformKeyEnv: 'AI_PLATFORM_KEY_ANTHROPIC',
    // Added 01/12/2026 at the project owner's request to test with a Claude key. API data is not
    // used for training by default; customer data still goes pseudonymised only (AI-19).
    crmData: true,
    suggested: {
      FAST: 'claude-haiku-5-5',
      BALANCED: 'claude-sonnet-5-5',
      DEEP: 'claude-opus-5-5',
    },
  },
] as const;

export type AiProviderId = (typeof AI_PROVIDERS)[number]['id'];
export type AiIntegration = (typeof AI_PROVIDERS)[number]['integration'];
export const AI_PROVIDER_IDS = AI_PROVIDERS.map((item) => item.id);
export const AI_TIERS = ['FAST', 'BALANCED', 'DEEP'] as const;
export type AiTier = (typeof AI_TIERS)[number];

export const providerOf = (id: string) =>
  AI_PROVIDERS.find((item) => item.id === id);

/** AI-17: the models to offer when a provider has no live list. */
export const knownModelsOf = (id: string): readonly string[] => {
  const entry = providerOf(id);
  return entry && 'knownModels' in entry ? entry.knownModels : [];
};

/** AI-17: chat models only; embedding, speech, image and video models are left out. */
const NOT_CHAT =
  /embed|tts|audio|speech|transcri|whisper|image|imagen|veo|video|aqa|rerank|moderation|realtime/i;

export function chatModels(ids: string[]): string[] {
  return [
    ...new Set(
      ids
        // Gemini lists ids as `models/gemini-...`
        .map((id) => id.replace(/^models\//, ''))
        .filter((id) => id && !NOT_CHAT.test(id)),
    ),
  ].sort();
}

export type ProviderErrorCode =
  | 'ai_key_invalid'
  | 'ai_model_unavailable'
  | 'ai_rate_limited'
  | 'ai_provider_error';

/**
 * AI-16: how a provider's answer reads to the GA. Gemini rejects a bad key with 400 and a message
 * about the API key rather than 401, so the message is read too. Out of credit (DeepSeek and
 * Gemini 402, Qwen 403 `Arrearage`, Anthropic 400 "credit balance is too low") reads as a key problem, since the GA fixes it on the
 * provider's side.
 */
export function providerErrorCode(
  status: number,
  message = '',
): ProviderErrorCode {
  if (status === 401 || status === 402 || status === 403)
    return 'ai_key_invalid';
  if (status === 400 && /api[ _-]?key|credit balance/i.test(message))
    return 'ai_key_invalid';
  if (status === 404) return 'ai_model_unavailable';
  // Anthropic answers 529 when it is overloaded
  if (status === 429 || status === 529) return 'ai_rate_limited';
  return 'ai_provider_error';
}
