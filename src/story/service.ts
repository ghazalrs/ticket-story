// What the getStory resolver runs: serve the shared cached story when it's
// fresh and the viewer may see it, otherwise write a new one (and save it when
// it's safe to share). The rules live in cache-rules.ts; this file does the I/O.
//
// Storage is Forge's Key-Value Store (@forge/kvs). It belongs to the app, not
// to a user, which is why the access check in access.ts runs before a cached
// story is shown.

import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import type { Section } from '../types';
import { accessFailures } from './access';
import { CACHE_TTL_DAYS, cacheKey, decide, hasCurrentShape, isStale, refsToCheck, type CachedStory } from './cache-rules';
import { generateStory } from './generate';
import type { StoryResult } from './types';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function getStoryForViewer(issueKey: string, cloudId: string, refresh: boolean): Promise<Section<StoryResult>> {
  // The ticket's id (the cache key) and `updated` (for staleness), read as the viewer.
  let issue: { id: string; updated: string };
  try {
    const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=updated`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Jira returned ${response.status}`);
    const body = (await response.json()) as { id: string; fields: { updated?: string } };
    issue = { id: body.id, updated: body.fields.updated ?? '' };
  } catch (error) {
    return { ok: false, error: `Couldn't load ${issueKey}: ${message(error)}` };
  }

  const cacheNotes: string[] = [];
  const key = cacheKey(issue.id);

  // A storage problem must never break the panel: carry on as if nothing was cached.
  let cached: CachedStory | undefined;
  try {
    cached = await kvs.get<CachedStory>(key);
  } catch (error) {
    console.log(JSON.stringify({ event: 'cacheReadFailed', issueId: issue.id, error: message(error) }));
    cacheNotes.push(`The saved story couldn't be read (${message(error)}), so a new one was written.`);
  }

  // A saved story in an older or unexpected shape is treated as missing, so it gets rewritten.
  if (cached && !hasCurrentShape(cached.story)) {
    console.log(JSON.stringify({ event: 'cacheShapeMismatch', issueId: issue.id, key }));
    cached = undefined;
  }

  const now = new Date();
  const stale = cached ? isStale(cached, issue.updated, now) : true;
  // Only a fresh story is checked: a stale one is replaced whatever the check says (see decide in cache-rules.ts).
  const failures = cached && !stale ? await accessFailures(refsToCheck(cached.story)) : [];
  const decision = decide({ hasCached: cached !== undefined, stale, refresh, accessOk: cached ? failures.length === 0 : null });

  // One line per request in `forge logs`: ids, flags and HTTP statuses only, never story text.
  console.log(
    JSON.stringify({ event: 'getStory', issueId: issue.id, cached: cached !== undefined, stale, refresh, decision, failures }),
  );
  if (decision === 'generate-only') {
    cacheNotes.push("This story was written for you and not shared, because the saved one cites something you can't open.");
  }

  if (decision === 'show' && cached) {
    return { ok: true, value: { story: cached.story, fromCache: true, cacheNotes } };
  }

  const generated = await generateStory(issueKey, cloudId);
  if (!generated.ok) return generated;
  // What the panel no longer shows: model, cost drivers and how many unsourced sentences were dropped.
  const { model, inputTokens, outputTokens, durationMs, droppedSentences } = generated.value;
  console.log(
    JSON.stringify({ event: 'storyWritten', issueId: issue.id, model, inputTokens, outputTokens, durationMs, droppedSentences }),
  );

  if (decision === 'generate-and-save') {
    try {
      const value: CachedStory = { story: generated.value, ticketUpdated: issue.updated };
      await kvs.set(key, value, { ttl: { unit: 'DAYS', value: CACHE_TTL_DAYS } });
    } catch (error) {
      console.log(JSON.stringify({ event: 'cacheWriteFailed', issueId: issue.id, error: message(error) }));
      cacheNotes.push(`The story couldn't be saved (${message(error)}), so it will be written again next time.`);
    }
  }
  return { ok: true, value: { story: generated.value, fromCache: false, cacheNotes } };
}
