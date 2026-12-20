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
  /** text is the comment itself (cut to MAX_COMMENT_TEXT), shown in the panel instead of opening the ticket. */
  | { kind: 'comment'; key: string; commentId: string; author: string; created: string; text: string }
  /** pageId is null when the link had no usable id (then only the title, visible on the ticket, was used). */
  | { kind: 'page'; title: string; url: string; pageId: string | null };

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

/**
 * The story's sections, in display order. Blockers and risks are covered by the
 * progress judgment's reasons, and people by its "who to ask", so the story
 * doesn't say the same thing twice.
 */
export const SECTION_TITLES = ['Why it exists', 'Goal', 'Decisions'] as const;
export type SectionTitle = (typeof SECTION_TITLES)[number];

/** Sentences per section, so the story stays short. */
export const MAX_SENTENCES_PER_SECTION = 2;

/** Sources kept per sentence: the most direct ones, so sentences aren't buried in links. */
export const MAX_SOURCES_PER_SENTENCE = 2;

/** A ticket the app lists itself (not written by the model), such as an open blocker. */
export interface TicketLink {
  key: string;
  summary: string;
  status: string;
}

/** The four progress verdicts, in the order the prompt explains them. */
export const VERDICTS = ['On track', 'At risk', 'Blocked', 'Done'] as const;
export type Verdict = (typeof VERDICTS)[number];

/** Reasons per verdict, and who-to-ask lines, so the block stays short. */
export const MAX_REASONS = 2;
export const MAX_WHO_TO_ASK = 2;

/** The progress judgment: the model's verdict and sourced sentences, plus app-computed blockers. */
export interface Progress {
  verdict: Verdict;
  reasons: StorySentence[];
  whoToAsk: StorySentence[];
  /** From the app's signals, never from the model. */
  openBlockers: TicketLink[];
}

/** What the getStory resolver returns on success. */
export interface Story {
  /** Null when the model gave no usable, sourced judgment; the story still shows. */
  progress: Progress | null;
  /** Open blockers from the signals, shown even when there is no judgment. */
  openBlockers: TicketLink[];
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
  /** When the story was written (ISO timestamp). */
  generatedAt: string;
}

/** What getStory returns: the story, and whether it came from the shared cache. */
export interface StoryResult {
  story: Story;
  fromCache: boolean;
  /** Problems with the cache itself (for example storage being unavailable); never saved. */
  cacheNotes: string[];
}
