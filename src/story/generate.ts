// Writes the story: gather the context, ask Forge LLMs, check the reply.
// Each call is billed (about 5 cents on Sonnet), so it is only called through
// service.ts, which serves the shared cached story whenever it can.

import { chat } from '@forge/llm';
import { gatherStoryInput } from './gather';
import { parseStory } from './parse';
import { buildUserPrompt, SYSTEM_PROMPT } from './prompt';
import { buildSources } from './sources';
import { computeSignals } from './signals';
import type { Section } from '../types';
import type { Story } from './types';

/** The model for the story (see the spec's Decisions table). */
export const STORY_MODEL = 'claude-sonnet-5-5';

export async function generateStory(issueKey: string, cloudId: string): Promise<Section<Story>> {
  const gathered = await gatherStoryInput(issueKey, cloudId);
  if (!gathered.ok) return gathered;

  // Facts the model must not compute itself (dates, days left, blockers).
  const signals = computeSignals(gathered.input, new Date());
  const sources = buildSources(gathered.input, signals);
  const started = Date.now();
  let reply: string;
  let usage: { input_tokens?: number; output_tokens?: number } | undefined;
  try {
    const response = await chat({
      model: STORY_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(sources) },
      ],
      temperature: 0,
      max_completion_tokens: 2000,
    });
    const content = response.choices[0]?.message.content;
    reply = typeof content === 'string' ? content : (content ?? []).map((part) => part.text).join('');
    usage = response.usage;
  } catch (error) {
    return { ok: false, error: `The model call failed: ${error instanceof Error ? error.message : String(error)}` };
  }
  const durationMs = Date.now() - started;

  const parsed = parseStory(reply, sources, signals);
  if (!parsed.ok) return parsed;

  return {
    ok: true,
    value: {
      progress: parsed.progress,
      openBlockers: signals.openBlockers,
      sections: parsed.sections,
      droppedSentences: parsed.droppedSentences,
      notes: gathered.notes,
      model: STORY_MODEL,
      inputTokens: usage?.input_tokens ?? null,
      outputTokens: usage?.output_tokens ?? null,
      durationMs,
      generatedAt: new Date().toISOString(),
    },
  };
}
