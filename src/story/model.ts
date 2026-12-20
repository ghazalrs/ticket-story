// One Forge LLMs call, shared by the story and "Ask this ticket". Each call is
// billed per token (no free allowance; capped at $1 per hour for apps that
// aren't paid Marketplace apps), so callers only make one when they must.

import { chat } from '@forge/llm';

/** The model for the story and answers (see specs/2026-12-19-story.md). */
export const STORY_MODEL = 'claude-sonnet-5-5';

export interface ModelReply {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
  durationMs: number;
}

/** Sends a system and a user message at temperature 0 and returns the reply text. Throws on failure. */
export async function askModel(system: string, user: string, maxTokens: number): Promise<ModelReply> {
  const started = Date.now();
  const response = await chat({
    model: STORY_MODEL,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0,
    max_completion_tokens: maxTokens,
  });
  const content = response.choices[0]?.message.content;
  return {
    text: typeof content === 'string' ? content : (content ?? []).map((part) => part.text).join(''),
    inputTokens: response.usage?.input_tokens ?? null,
    outputTokens: response.usage?.output_tokens ?? null,
    durationMs: Date.now() - started,
  };
}
