// Types for the ticket's story, shared by the backend (which builds it) and the
// panel (which shows it). No Forge imports, so the panel can import this file.

/**
 * Where a claim comes from. The panel turns each one into a link:
 *   - ticket:  a Jira ticket (this one or a related one)
 *   - comment: one comment on this ticket
 *   - page:    a linked Confluence page
 * Resolvers don't know the site URL, so tickets and comments carry only their
 * key and id; the panel builds the URL with its own siteUrl.
 */
export type SourceRef =
  | { kind: 'ticket'; key: string }
  | { kind: 'comment'; key: string; commentId: string; author: string; created: string }
  | { kind: 'page'; title: string; url: string };

/** One sentence of the story and the sources it was checked against. */
export interface StorySentence {
  text: string;
  /** Never empty: sentences without a valid source are dropped before this point. */
  sources: SourceRef[];
}

export interface StorySection {
  title: SectionTitle;
  sentences: StorySentence[];
}

/** The five questions the mission says a story answers, in display order. */
export const SECTION_TITLES = ['Why it exists', 'Goal', 'Decisions', 'Blockers and risks', 'People'] as const;
export type SectionTitle = (typeof SECTION_TITLES)[number];

/** Sentences per section, so the story stays short. */
export const MAX_SENTENCES_PER_SECTION = 3;

/** What the getStory resolver returns on success. */
export interface Story {
  sections: StorySection[];
  /** How many sentences the model wrote that were dropped for lacking a valid source. */
  droppedSentences: number;
  /** Parts of the context that couldn't be read (for example a page), shown as a small note. */
  notes: string[];
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  /** How long the model call took, in milliseconds. */
  durationMs: number;
}
