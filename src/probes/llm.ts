// Forge LLMs probe: one tiny chat call, to prove the app can reach a model.
//
// Forge LLMs (`@forge/llm`) run Claude models inside Atlassian's platform.
// The app declares an `llm` module in manifest.yml; there is no API key.
// Usage is billed to the developer's Developer Space with no free allowance,
// so this probe keeps the prompt and the reply to a handful of tokens.
//
// Docs: https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api/

import { chat, list } from '@forge/llm';
import { pickCheapestHaiku } from './pick-model';

export type LlmProbeResult =
  | {
      ok: true;
      model: string;
      reply: string;
      inputTokens: number | null;
      outputTokens: number | null;
      creditsPerMillion: { input: number; output: number };
    }
  | { ok: false; error: string };

/** Lists models (not billed), then sends one short, billed chat request. */
export async function runLlmProbe(): Promise<LlmProbeResult> {
  try {
    const { models } = await list();
    const model = pickCheapestHaiku(models);
    if (!model) {
      return { ok: false, error: `No active Haiku model. Listed: ${models.map((m) => m.model).join(', ') || 'none'}` };
    }

    const response = await chat({
      model: model.model,
      messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
      max_completion_tokens: 5,
      temperature: 0,
    });
    const content = response.choices[0]?.message.content;
    const reply = typeof content === 'string' ? content : (content ?? []).map((part) => part.text).join('');

    return {
      ok: true,
      model: model.model,
      reply,
      inputTokens: response.usage?.input_tokens ?? null,
      outputTokens: response.usage?.output_tokens ?? null,
      creditsPerMillion: {
        input: model.pricing.inputCreditsPerMillionTokens,
        output: model.pricing.outputCreditsPerMillionTokens,
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
