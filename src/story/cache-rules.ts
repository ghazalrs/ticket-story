// The rules for the shared story cache, kept free of Forge imports so they can
// be unit-tested. The resolver (story/service.ts) does the I/O; this file only
// decides.
//
// One story is cached per ticket and shared by everyone who opens it. Because
// each story was written from what its author could read, a cached story is
// only shown to a viewer after checking, as that viewer, that they can open
// every ticket, comment, page and goal it cites (see story/access.ts).

import type { Story } from './types';

/** How long a cached story is kept, in days (Forge KVS TTL). */
export const CACHE_TTL_DAYS = 30;

/** What is stored per ticket. */
export interface CachedStory {
  story: Story;
  /** The ticket's `updated` timestamp when the story was written. */
  ticketUpdated: string;
}

/**
 * Bump when the stored shape changes, so stories saved by an older version are
 * ignored (and expire through the TTL) instead of being read with missing fields.
 * v2: comment sources carry the comment text.
 * v3: three sections (blockers and people moved into the progress judgment), shorter caps.
 * v4: `dates` for the verdict card, and "who to ask" rows carry a `name`.
 * v5: same shape; bumped once so stories citing comments deleted by the demo reseed are rewritten.
 * v6: sources can be Atlassian goals (kind "goal"), so stories are rewritten to include them.
 */
export const CACHE_VERSION = 6;

/** The KVS key for a ticket's story. The issue id survives a move to another project; the key doesn't. */
export function cacheKey(issueId: string): string {
  return `story:v${CACHE_VERSION}:${issueId}`;
}

/**
 * True when a saved story has the shape this version of the panel draws:
 * `dates` for the verdict card, and a name on every "who to ask" row. The key's
 * version should already keep old stories out; this also guards against an
 * entry written by other code under the same key, which would otherwise crash
 * the panel. Unit-tested.
 */
export function hasCurrentShape(story: unknown): story is Story {
  const candidate = story as Partial<Story> | null;
  if (!candidate || typeof candidate !== 'object') return false;
  if (!candidate.dates || typeof candidate.dates !== 'object') return false;
  if (!Array.isArray(candidate.sections)) return false;
  const people = candidate.progress?.whoToAsk ?? [];
  return Array.isArray(people) && people.every((person) => typeof person?.name === 'string' && person.name !== '');
}

/** YYYY-MM-DD (UTC) of a timestamp or Date. */
function utcDay(value: string | Date): string {
  return (typeof value === 'string' ? new Date(value) : value).toISOString().slice(0, 10);
}

/**
 * A cached story is stale when the ticket changed since it was written (edits,
 * comments, transitions and link changes all bump `updated`), or when it was
 * written on an earlier UTC day (the progress judgment's "days left" would be
 * wrong). Unit-tested.
 */
export function isStale(cached: CachedStory, currentUpdated: string, now: Date): boolean {
  if (cached.ticketUpdated !== currentUpdated) return true;
  const written = Date.parse(cached.story.generatedAt);
  if (Number.isNaN(written)) return true;
  return utcDay(cached.story.generatedAt) !== utcDay(now);
}

/** Everything a viewer must be able to open before they may see a cached story. */
export interface RefsToCheck {
  ticketKeys: string[];
  commentIds: string[];
  pageIds: string[];
  /** Cited goals, each with the ticket it was found on, so access.ts can ask the graph for that ticket's goals. */
  goals: { id: string; workItemAri: string }[];
}

/**
 * Collects the cited tickets, comments, pages and goals (deduped), plus the open
 * blockers the panel lists. Pages without an id only contributed their title,
 * which is shown on the ticket itself, so they need no check. Unit-tested.
 */
export function refsToCheck(story: Story): RefsToCheck {
  const tickets = new Set<string>();
  const comments = new Set<string>();
  const pages = new Set<string>();
  const goals = new Map<string, { id: string; workItemAri: string }>();

  const sentences = [
    ...story.sections.flatMap((section) => section.sentences),
    ...(story.progress ? [...story.progress.reasons, ...story.progress.whoToAsk] : []),
  ];
  for (const ref of sentences.flatMap((sentence) => sentence.sources)) {
    if (ref.kind === 'ticket') tickets.add(ref.key);
    else if (ref.kind === 'comment') {
      tickets.add(ref.key);
      comments.add(ref.commentId);
    } else if (ref.kind === 'goal') goals.set(ref.id, { id: ref.id, workItemAri: ref.workItemAri });
    else if (ref.pageId) pages.add(ref.pageId);
  }
  for (const blocker of story.openBlockers) tickets.add(blocker.key);

  return { ticketKeys: [...tickets], commentIds: [...comments], pageIds: [...pages], goals: [...goals.values()] };
}

/**
 * What to do when the panel asks for a story:
 *   - show:              the cached story is fresh, the viewer passed the access check, and no refresh was asked for
 *   - generate-and-save: write a new story and share it
 *   - generate-only:     write a story for this viewer but don't save it, because they can't open everything the
 *                        fresh cached story cites; their story may be narrower and must not replace the shared one
 * A stale story is always replaced, even when the access check fails. Jira can't tell a deleted comment or page
 * from one the viewer can't see, so after a source is deleted every viewer would fail the check, and no new
 * story would ever be saved (each view billed, until the 30-day TTL). The new story is written only from what
 * this viewer can read, so nothing hidden leaks; the trade-off is that a viewer with less access can leave a
 * thinner shared story until it goes stale again (the ticket changes, or the next UTC day).
 * `accessOk` is null when there is no cached story to check. Unit-tested.
 */
export type CacheDecision = 'show' | 'generate-and-save' | 'generate-only';

export function decide(input: { hasCached: boolean; stale: boolean; refresh: boolean; accessOk: boolean | null }): CacheDecision {
  if (!input.hasCached) return 'generate-and-save';
  // Out of date: replace it, whatever the access check said (see above).
  if (input.stale) return 'generate-and-save';
  if (input.accessOk !== true) return 'generate-only';
  if (input.refresh) return 'generate-and-save';
  return 'show';
}

/** "just now", "12 minutes ago", "3 hours ago", "2 days ago". Unit-tested. */
export function writtenAgo(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (Number.isNaN(minutes) || minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
