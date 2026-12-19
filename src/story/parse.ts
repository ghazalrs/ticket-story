// Checks the model's reply before anything reaches the panel.
// This is where "every claim has a source" is enforced: a sentence that cites
// no source, or only numbers that don't exist, is dropped. Pure, unit-tested.

import type { Source } from './sources';
import { MAX_SENTENCES_PER_SECTION, SECTION_TITLES, type SourceRef, type StorySection } from './types';

export type ParsedStory =
  | { ok: true; sections: StorySection[]; droppedSentences: number }
  | { ok: false; error: string };

/** The JSON we asked for; everything is optional because the model may not comply. */
interface RawReply {
  sections?: Array<{ title?: unknown; sentences?: Array<{ text?: unknown; sources?: unknown }> }>;
}

/**
 * Pulls the JSON object out of the reply. Models sometimes wrap it in a code
 * fence or add a line before it, so we take the outermost {...}.
 */
function extractJson(reply: string): unknown {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('no JSON object in the reply');
  return JSON.parse(reply.slice(start, end + 1));
}

export function parseStory(reply: string, sources: Source[]): ParsedStory {
  let raw: RawReply;
  try {
    raw = extractJson(reply) as RawReply;
  } catch (error) {
    return { ok: false, error: `The model's reply wasn't valid JSON (${error instanceof Error ? error.message : String(error)}).` };
  }
  if (!Array.isArray(raw.sections)) {
    return { ok: false, error: "The model's reply had no sections." };
  }

  const byNumber = new Map(sources.map((source) => [source.n, source.ref]));
  let dropped = 0;

  // Always return all five sections in display order, whatever order the model used.
  const sections = SECTION_TITLES.map((title): StorySection => {
    const rawSection = raw.sections?.find((section) => section.title === title);
    const sentences = [];
    for (const rawSentence of rawSection?.sentences ?? []) {
      const text = typeof rawSentence.text === 'string' ? rawSentence.text.trim() : '';
      const refs = resolveSources(rawSentence.sources, byNumber);
      if (text === '' || refs.length === 0) {
        dropped += 1;
        continue;
      }
      sentences.push({ text, sources: refs });
    }
    dropped += Math.max(0, sentences.length - MAX_SENTENCES_PER_SECTION);
    return { title, sentences: sentences.slice(0, MAX_SENTENCES_PER_SECTION) };
  });

  return { ok: true, sections, droppedSentences: dropped };
}

/** Maps cited numbers to sources, skipping unknown numbers and repeats. */
function resolveSources(cited: unknown, byNumber: Map<number, SourceRef>): SourceRef[] {
  if (!Array.isArray(cited)) return [];
  const seen = new Set<number>();
  const refs: SourceRef[] = [];
  for (const value of cited) {
    const n = typeof value === 'number' ? value : Number(value);
    const ref = byNumber.get(n);
    if (ref && !seen.has(n)) {
      seen.add(n);
      refs.push(ref);
    }
  }
  return refs;
}
