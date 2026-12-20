// The askTicket resolver's work: validate the question, gather the same
// numbered sources as the story (as the user), ask the model and check the
// answer. Answers aren't cached: each question is billed (about 3 to 5 cents).

import type { Section } from '../types';
import { gatherStoryInput } from '../story/gather';
import { askModel, type ModelReply } from '../story/model';
import { computeSignals } from '../story/signals';
import { buildSources } from '../story/sources';
import type { SourceRef } from '../story/types';
import { ASK_SYSTEM_PROMPT, buildAskPrompt, parseAnswer, validateQuestion } from './answer';

/**
 * What the panel gets back: the checked sentences (empty means "couldn't find
 * the answer") and the sources for the whole answer, shown once under it.
 */
export interface Answer {
  sentences: string[];
  sources: SourceRef[];
}

export async function answerQuestion(issueKey: string, cloudId: string, rawQuestion: unknown): Promise<Section<Answer>> {
  // Checked before any Jira or model call, so a bad question costs nothing.
  const checked = validateQuestion(rawQuestion);
  if (!checked.ok) return checked;

  const gathered = await gatherStoryInput(issueKey, cloudId);
  if (!gathered.ok) return gathered;
  const sources = buildSources(gathered.input, computeSignals(gathered.input, new Date()));

  let reply: ModelReply;
  try {
    reply = await askModel(ASK_SYSTEM_PROMPT, buildAskPrompt(sources, checked.question), 600);
  } catch (error) {
    return { ok: false, error: `The model call failed: ${error instanceof Error ? error.message : String(error)}` };
  }
  const parsed = parseAnswer(reply.text, sources);
  if (!parsed.ok) return parsed;

  // Cost and quality data for the logs; never the question or the answer text.
  console.log(
    JSON.stringify({
      event: 'questionAnswered',
      issueKey,
      sentences: parsed.sentences.length,
      sources: parsed.sources.length,
      droppedSentences: parsed.droppedSentences,
      inputTokens: reply.inputTokens,
      outputTokens: reply.outputTokens,
      durationMs: reply.durationMs,
    }),
  );
  return { ok: true, value: { sentences: parsed.sentences, sources: parsed.sources } };
}
