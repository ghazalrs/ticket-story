// The `get-ticket-sources` Rovo action.
//
// A Rovo agent can't read Jira by itself: it calls *actions* that the app
// declares in manifest.yml. When someone asks the Ticket Story agent about a
// ticket, Rovo fills in `issueKey` from the conversation and calls this
// function. It returns the same numbered sources the panel's story and answers
// use (the ticket, progress signals, related tickets, pages and comments),
// each with a label and a URL, so Rovo's model can cite every fact as a link.
// Everything is read as the user who is chatting, so their permissions apply.
//
// Docs: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/

import api, { route } from '@forge/api';
import { gatherStoryInput } from '../story/gather';
import { computeSignals } from '../story/signals';
import { buildSources } from '../story/sources';
import type { Section } from '../types';
import { findCloudId, normalizeIssueKey, toActionSources, type ActionSource } from './sources';

export interface TicketSources {
  issueKey: string;
  sources: ActionSource[];
  /** Parts that couldn't be read, such as a page the user can't open. */
  notes: string[];
}

/** The site's base URL (for links), read as the user; action contexts don't include it. */
async function siteBaseUrl(): Promise<string> {
  const response = await api.asUser().requestJira(route`/rest/api/3/serverInfo`, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Jira returned ${response.status}`);
  return ((await response.json()) as { baseUrl: string }).baseUrl.replace(/\/$/, '');
}

/** The function manifest.yml points at. Forge calls it with (payload, context). */
export async function getTicketSourcesAction(payload: unknown, context: unknown): Promise<Section<TicketSources>> {
  const raw = (payload as { issueKey?: unknown } | undefined)?.issueKey;
  const issueKey = normalizeIssueKey(raw);
  if (!issueKey) return { ok: false, error: `"${String(raw)}" is not a Jira ticket key. Use a key like WHD-1.` };

  const notes: string[] = [];
  // Without a cloud id, Teamwork Graph (child work items) can't be asked; the rest still works.
  const cloudId = findCloudId(payload, context);
  if (!cloudId) notes.push('Child work items were skipped: no cloud id in the action context.');

  let siteUrl: string;
  try {
    siteUrl = await siteBaseUrl();
  } catch (error) {
    return { ok: false, error: `Couldn't read the site URL: ${error instanceof Error ? error.message : String(error)}` };
  }

  const gathered = await gatherStoryInput(issueKey, cloudId);
  if (!gathered.ok) return gathered;
  const sources = buildSources(gathered.input, computeSignals(gathered.input, new Date()));
  return {
    ok: true,
    value: { issueKey, sources: toActionSources(sources, siteUrl), notes: [...notes, ...gathered.notes] },
  };
}
