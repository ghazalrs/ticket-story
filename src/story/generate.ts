// Writes the story: gather the context, ask Forge LLMs, check the reply.
// Each call is billed (about 5 cents on Sonnet), so it is only called through
// service.ts, which serves the shared cached story whenever it can.

import { gatherStoryInput } from './gather';
import { parseStory } from './parse';
import { buildUserPrompt, SYSTEM_PROMPT } from './prompt';
import { buildSources } from './sources';
import { computeSignals } from './signals';
import type { Section } from '../types';
import { askModel, STORY_MODEL, type ModelReply } from './model';
import type { Story } from './types';

export async function generateStory(issueKey: string, cloudId: string): Promise<Section<Story>> {
  const gathered = await gatherStoryInput(issueKey, cloudId);
  if (!gathered.ok) return gathered;

  // Facts the model must not compute itself (dates, days left, blockers).
  const signals = computeSignals(gathered.input, new Date());
  const sources = buildSources(gathered.input, signals);
  let reply: ModelReply;
  try {
    reply = await askModel(SYSTEM_PROMPT, buildUserPrompt(sources), 2000);
  } catch (error) {
    return { ok: false, error: `The model call failed: ${error instanceof Error ? error.message : String(error)}` };
  }

  const parsed = parseStory(reply.text, sources, signals);
  if (!parsed.ok) return parsed;

  return {
    ok: true,
    value: {
      progress: parsed.progress,
      // Copied from the signals so the panel can show the date line without any date math of its own.
      dates: {
        dueDate: signals.dueDate,
        daysLeft: signals.daysLeft,
        resolvedOn: signals.resolvedOn,
        daysLateAtResolution: signals.daysLateAtResolution,
      },
      openBlockers: signals.openBlockers,
      sections: parsed.sections,
      droppedSentences: parsed.droppedSentences,
      notes: gathered.notes,
      model: STORY_MODEL,
      inputTokens: reply.inputTokens,
      outputTokens: reply.outputTokens,
      durationMs: reply.durationMs,
      generatedAt: new Date().toISOString(),
    },
  };
}
