// Checks, as the viewer, that they can open everything a cached story cites.
// A story is written from what its *author* could read; before it's shown to
// anyone else, this makes sure it can't reveal a ticket, comment, page or goal
// the viewer isn't allowed to see. Every call uses asUser(), so Jira,
// Confluence and the Teamwork Graph apply the viewer's own permissions.

import api, { route } from '@forge/api';
import type { RefsToCheck } from './cache-rules';
import { fetchGoals } from './goals';

/** One failed check, for the logs: which kind of ref, and why (an HTTP status or a short reason). */
export type AccessFailure = { kind: 'tickets' | 'comments' | 'page' | 'goals'; detail: string };

/**
 * Checks every ref as the viewer. Returns the failures; an empty list means the
 * viewer can open everything. Any error counts as a failure.
 */
export async function accessFailures(refs: RefsToCheck): Promise<AccessFailure[]> {
  const results = await Promise.all([
    guard('tickets', () => canSeeTickets(refs.ticketKeys)),
    guard('comments', () => canSeeComments(refs.commentIds)),
    ...refs.pageIds.map((pageId) => guard('page', () => canSeePage(pageId))),
    guard('goals', () => canSeeGoals(refs.goals)),
  ]);
  return results.filter((result): result is AccessFailure => result !== null);
}

/** Runs one check; null means it passed. */
async function guard(kind: AccessFailure['kind'], check: () => Promise<string | null>): Promise<AccessFailure | null> {
  try {
    const detail = await check();
    return detail === null ? null : { kind, detail };
  } catch (error) {
    return { kind, detail: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * One JQL search for all the keys. Jira rejects the query (400) when a key
 * doesn't exist or the viewer can't browse it, and only returns tickets the
 * viewer can see, so both cases fail the check.
 */
async function canSeeTickets(keys: string[]): Promise<string | null> {
  if (keys.length === 0) return null;
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql: `key in (${keys.join(',')})`, fields: ['key'], maxResults: keys.length }),
  });
  if (!response.ok) return `Jira returned ${response.status}`;
  const body = (await response.json()) as { issues?: unknown[] };
  const found = body.issues?.length ?? 0;
  return found === keys.length ? null : `${found} of ${keys.length} tickets visible`;
}

/**
 * Comments can be restricted to a role or group. The comment list API only
 * returns the comments the caller may view, so every id must come back.
 */
async function canSeeComments(ids: string[]): Promise<string | null> {
  if (ids.length === 0) return null;
  // The request body takes only `ids`; paging options would go in the query string.
  const response = await api.asUser().requestJira(route`/rest/api/3/comment/list`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: ids.map(Number) }),
  });
  if (!response.ok) return `Jira returned ${response.status}`;
  const body = (await response.json()) as { values?: { id?: string | number }[] };
  const seen = new Set((body.values ?? []).map((comment) => String(comment.id)));
  const missing = ids.filter((id) => !seen.has(id)).length;
  return missing === 0 ? null : `${missing} of ${ids.length} comments not visible`;
}

/** A page the viewer can't read returns 403 or 404. */
async function canSeePage(pageId: string): Promise<string | null> {
  const response = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}`, { headers: { Accept: 'application/json' } });
  return response.ok ? null : `page ${pageId}: Confluence returned ${response.status}`;
}

/**
 * There is no curated query for one goal by id, so this asks the graph, as the
 * viewer, for the goals of each ticket a cited goal was found on. The graph only
 * returns goals the viewer can see, and only while the link still exists, so
 * every cited goal must come back. One request per ticket (at most two: the
 * ticket and its parent).
 */
async function canSeeGoals(goals: RefsToCheck['goals']): Promise<string | null> {
  if (goals.length === 0) return null;
  const workItems = [...new Set(goals.map((goal) => goal.workItemAri))];
  const visible = new Set(
    (await Promise.all(workItems.map((ari) => fetchGoals(ari, '')))).flat().map((goal) => goal.id),
  );
  const missing = goals.filter((goal) => !visible.has(goal.id)).length;
  return missing === 0 ? null : `${missing} of ${goals.length} goals not visible`;
}
