// Checks the model's reply before anything reaches the panel.
// This is where "every claim has a source" is enforced: a sentence that cites
// no source, or only numbers that don't exist, is dropped. Pure, unit-tested.

import type { Source } from './sources';
import type { Signals } from './signals';
import {
  MAX_REASONS,
  MAX_SENTENCES_PER_SECTION,
  MAX_SOURCES_PER_SENTENCE,
  MAX_WHO_TO_ASK,
  SECTION_TITLES,
  VERDICTS,
  type PersonToAsk,
  type Progress,
  type SourceRef,
  type StorySection,
  type StorySentence,
  type Verdict,
} from './types';

export type ParsedStory =
  | { ok: true; sections: StorySection[]; progress: Progress | null; droppedSentences: number }
  | { ok: false; error: string };

/** One sentence as the model wrote it; checked before use. Shared with ask/answer.ts. */
export type RawSentence = { text?: unknown; sources?: unknown };

/** One "who to ask" item as the model wrote it: a sentence plus the person's name. */
type RawPerson = RawSentence & { name?: unknown };

/** The JSON we asked for; everything is optional because the model may not comply. */
interface RawReply {
  sections?: Array<{ title?: unknown; sentences?: RawSentence[] }>;
  progress?: { verdict?: unknown; reasons?: RawSentence[]; whoToAsk?: RawPerson[] } | null;
}

/**
 * Pulls the JSON object out of the reply. Models sometimes wrap it in a code
 * fence or add a line before it, so we take the outermost {...}.
 */
export function extractJson(reply: string): unknown {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('no JSON object in the reply');
  return JSON.parse(reply.slice(start, end + 1));
}

/**
 * Checks the reply. `signals` drive the progress rules: a resolved ticket is
 * always Done, and open blockers come from the signals, not the model.
 * Without signals, no progress judgment is returned.
 */
export function parseStory(reply: string, sources: Source[], signals?: Signals): ParsedStory {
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

  // Always return every section in display order, whatever order the model used.
  const sections = SECTION_TITLES.map((title): StorySection => {
    const rawSection = raw.sections?.find((section) => section.title === title);
    const sentences = [];
    for (const rawSentence of rawSection?.sentences ?? []) {
      const text = typeof rawSentence.text === 'string' ? rawSentence.text.trim() : '';
      const refs = resolveSources(rawSentence.sources, byNumber);
      if (text === '' || refs.length === 0 || guessesPronouns(text)) {
        dropped += 1;
        continue;
      }
      sentences.push({ text, sources: refs });
    }
    dropped += Math.max(0, sentences.length - MAX_SENTENCES_PER_SECTION);
    return { title, sentences: sentences.slice(0, MAX_SENTENCES_PER_SECTION) };
  });

  // The judgment is optional: anything wrong with it leaves progress null, never fails the story.
  let progress: Progress | null = null;
  if (signals) {
    const reasons = checkSentences(raw.progress?.reasons, byNumber, MAX_REASONS);
    const whoToAsk = checkPeople(raw.progress?.whoToAsk, sources, MAX_WHO_TO_ASK);
    dropped += reasons.dropped + whoToAsk.dropped;
    const said = raw.progress?.verdict;
    const verdict: Verdict | null = signals.resolved
      ? 'Done'
      : typeof said === 'string' && (VERDICTS as readonly string[]).includes(said) && said !== 'Done'
        ? (said as Verdict)
        : null;
    // An unresolved verdict needs at least one sourced reason; Done is a fact from Jira.
    if (verdict && (verdict === 'Done' || reasons.kept.length > 0)) {
      progress = { verdict, reasons: reasons.kept, whoToAsk: whoToAsk.kept, openBlockers: signals.openBlockers };
    }
  }

  return { ok: true, sections, progress, droppedSentences: dropped };
}

/**
 * Gendered pronouns the sources never establish. The prompt forbids them; any
 * sentence that still uses one is dropped rather than shown, the same way an
 * unsourced sentence is. Unit-tested.
 */
const GENDERED_PRONOUN = /\b(he|she|him|her|his|hers)\b/i;

export function guessesPronouns(text: string): boolean {
  return GENDERED_PRONOUN.test(text);
}

/** Keeps sentences with text, at least one valid source and no guessed pronouns, up to `max`. */
export function checkSentences(
  raw: RawSentence[] | undefined,
  byNumber: Map<number, SourceRef>,
  max: number,
): { kept: StorySentence[]; dropped: number } {
  const kept: StorySentence[] = [];
  let dropped = 0;
  for (const sentence of Array.isArray(raw) ? raw : []) {
    const text = typeof sentence?.text === 'string' ? sentence.text.trim() : '';
    const refs = resolveSources(sentence?.sources, byNumber);
    if (text === '' || refs.length === 0 || guessesPronouns(text)) dropped += 1;
    else kept.push({ text, sources: refs });
  }
  return { kept: kept.slice(0, max), dropped: dropped + Math.max(0, kept.length - max) };
}

/**
 * Checks "who to ask" items. Each keeps the sentence rules (text, at least one
 * valid source, no guessed pronouns) and also needs a name that appears in the
 * heading or text of one of its cited sources, so the model can't invent a
 * person or point at the wrong one. Unit-tested.
 */
export function checkPeople(
  raw: RawPerson[] | undefined,
  sources: Source[],
  max: number,
): { kept: PersonToAsk[]; dropped: number } {
  const byNumber = new Map(sources.map((source) => [source.n, source.ref]));
  // Lowercased heading and body per source number, for the name check.
  const textByNumber = new Map(sources.map((source) => [source.n, `${source.heading}\n${source.body}`.toLowerCase()]));
  const kept: PersonToAsk[] = [];
  let dropped = 0;
  for (const person of Array.isArray(raw) ? raw : []) {
    const name = typeof person?.name === 'string' ? person.name.trim() : '';
    const text = typeof person?.text === 'string' ? person.text.trim() : '';
    const refs = resolveSources(person?.sources, byNumber);
    const cited = Array.isArray(person?.sources) ? person.sources.map((value) => Number(value)) : [];
    const named = name !== '' && cited.some((n) => textByNumber.get(n)?.includes(name.toLowerCase()));
    if (text === '' || refs.length === 0 || !named || guessesPronouns(text)) dropped += 1;
    else kept.push({ name, text, sources: refs });
  }
  return { kept: kept.slice(0, max), dropped: dropped + Math.max(0, kept.length - max) };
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
  // The model lists the most direct sources first; keep only those.
  return refs.slice(0, MAX_SOURCES_PER_SENTENCE);
}
