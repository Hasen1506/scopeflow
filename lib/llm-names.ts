// Kept apart from lib/llm.ts so a page can name the provider without loading the client code for it.
export type LlmProvider = 'openai' | 'anthropic' | 'gemini';
/** The company a person's text goes to, as named beside every AI button. */
export const PROVIDER_NAMES: Record<LlmProvider, string> = {openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Google'};
export const providerName = (provider: string | null | undefined) => PROVIDER_NAMES[provider as LlmProvider] ?? 'The AI provider';
