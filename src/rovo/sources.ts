// The pure parts of the `get-ticket-sources` Rovo action, unit-tested.

import { sourceLabel, sourceUrl } from '../story/links';
import type { Source } from '../story/sources';

/** Jira keys look like WHD-1: a project key (letter first), a dash, a number. */
const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

/** Trims, upper-cases and validates a key typed or guessed in chat; null if it isn't a Jira key. */
export function normalizeIssueKey(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const key = input.trim().toUpperCase();
  return ISSUE_KEY.test(key) ? key : null;
}

/** One source as the agent sees it: a number, a label and a URL to cite, and the text to read. */
export interface ActionSource {
  n: number;
  label: string;
  url: string;
  /** What kind of source and from whom, for example "Comment by Maya on 2026-12-18". */
  heading: string;
  text: string;
}

/** Turns the story's numbered sources into what the action returns. */
export function toActionSources(sources: Source[], siteUrl: string): ActionSource[] {
  return sources.map((source) => ({
    n: source.n,
    label: sourceLabel(source.ref),
    url: sourceUrl(source.ref, siteUrl),
    heading: source.heading,
    text: source.body,
  }));
}

/**
 * Finds the cloud id in what Forge passes a Rovo action: a `context.cloudId`
 * in the payload, a `cloudId` on the context, or the id inside the install
 * context ARI ("ari:cloud:jira::site/<cloudId>"). Null if none is there.
 */
export function findCloudId(payload: unknown, context: unknown): string | null {
  const candidates = [
    (payload as { context?: { cloudId?: unknown } } | undefined)?.context?.cloudId,
    (context as { cloudId?: unknown } | undefined)?.cloudId,
  ];
  for (const value of candidates) if (typeof value === 'string' && value !== '') return value;
  const ari = (context as { installContext?: unknown } | undefined)?.installContext;
  const match = typeof ari === 'string' ? /site\/([0-9a-f-]+)$/.exec(ari) : null;
  return match ? match[1] : null;
}
