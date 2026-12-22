// Types for the ticket's story, shared by the backend (which builds it) and the
// panel (which shows it). No Forge imports, so the panel can import this file.

/**
 * Where a claim comes from. The panel turns each one into a link:
 *   - ticket:  a Jira ticket (this one or a related one)
 *   - comment: one comment on this ticket
 *   - page:    a linked Confluence page
 *   - goal:    an Atlassian goal the ticket or its parent contributes to (from the Teamwork Graph)
 * Resolvers don't know the site URL, so tickets and comments carry only their
 * key and id; the panel builds the URL with its own siteUrl. Goals carry their
 * full URL, because they live on home.atlassian.com, not on the Jira site.
 */
export type SourceRef =
  | { kind: 'ticket'; key: string }
  /** text is the comment itself (cut to MAX_COMMENT_TEXT), shown in the panel instead of opening the ticket. */
  | { kind: 'comment'; key: string; commentId: string; author: string; created: string; text: string }
  /** pageId is null when the link had no usable id (then only the title, visible on the ticket, was used). */
  | { kind: 'page'; title: string; url: string; pageId: string | null }
  /**
   * id is the goal's ARI. workItemAri is the ticket the graph linked it from (this ticket or its parent):
   * before a cached story is shown, the access check asks the graph, as the viewer, for that ticket's
   * goals again, and the goal must still be among them (see access.ts).
   */
  | { kind: 'goal'; id: string; name: string; url: string; workItemAri: string };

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

/**
 * One "Who to ask" row: a person named in the sources, what to ask them about
 * (a short topic phrase in `text`, such as "the retry policy") and the sources
 * that show it. It extends StorySentence, so source checks and the cache's
 * access check treat it like any other sentence.
 */
export interface PersonToAsk extends StorySentence {
  /** The person's name as the sources write it; parse.ts checks that a cited source mentions it. */
  name: string;
}

/** The progress judgment: the model's verdict and sourced sentences, plus app-computed blockers. */
export interface Progress {
  verdict: Verdict;
  reasons: StorySentence[];
  whoToAsk: PersonToAsk[];
  /** From the app's signals, never from the model. */
  openBlockers: TicketLink[];
}

/**
 * Date facts for the panel's verdict card, copied from the app's own signals
 * (signals.ts) when the story is written, never from the model. The cache
 * rewrites a story on each new UTC day, so `daysLeft` stays right.
 */
export interface StoryDates {
  /** YYYY-MM-DD, or null when the ticket has no due date. */
  dueDate: string | null;
  /** Whole days from the day the story was written to the due date; negative when overdue; null when resolved or undated. */
  daysLeft: number | null;
  /** YYYY-MM-DD the ticket was resolved; null while open. */
  resolvedOn: string | null;
  /** Whole days the ticket finished after its due date (negative: early); null if unknown. */
  daysLateAtResolution: number | null;
}

/** What the getStory resolver returns on success. */
export interface Story {
  /** The date facts for the verdict card. */
  dates: StoryDates;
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
