// Pure model choice for the Forge LLMs probe. Kept apart from llm.ts because
// importing @forge/llm needs the Forge runtime, which unit tests don't have.

// `import type` is erased at build time, so this file never loads the SDK.
import type { ModelDetails } from '@forge/llm';

/**
 * Pure: picks the cheapest *active* Haiku model from the platform's list.
 * "Cheapest" adds input and output credits per million tokens. Unit-tested.
 * Returns undefined if no active Haiku model is listed.
 */
export function pickCheapestHaiku(models: ModelDetails[]): ModelDetails | undefined {
  const cost = (model: ModelDetails) =>
    model.pricing.inputCreditsPerMillionTokens + model.pricing.outputCreditsPerMillionTokens;
  return models
    .filter((model) => model.class === 'haiku' && model.status === 'active')
    .sort((a, b) => cost(a) - cost(b))[0];
}
