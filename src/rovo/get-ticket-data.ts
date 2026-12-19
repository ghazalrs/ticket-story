// The `get-ticket-data` Rovo action.
//
// A Rovo agent can't read Jira by itself: it calls *actions* that the app
// declares in manifest.yml. When a user asks the Ticket Story agent about a
// ticket, Rovo fills in the action's `issueKey` input from the conversation and
// calls this function. It returns the same TicketData the panel shows, fetched
// as the user who is chatting, so Jira's permissions still apply.
//
// Docs: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/

import { fetchTicket } from '../jira/client';
import { mapTicket } from '../jira/map';
import type { Section, TicketData } from '../types';

/** Jira keys look like WHD-1: a project key (letter first), a dash, a number. */
const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

/**
 * Pure: trims, upper-cases and validates a key typed or guessed in chat.
 * Returns the clean key, or null if it isn't a Jira key. Unit-tested.
 */
export function normalizeIssueKey(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const key = input.trim().toUpperCase();
  return ISSUE_KEY.test(key) ? key : null;
}

/** The action's inputs, as declared in manifest.yml. */
interface ActionPayload {
  issueKey?: unknown;
}

/**
 * Action handler. Forge calls it with the inputs as the payload.
 * `fetch` is a parameter only so the unit test can check that a bad key never
 * reaches Jira; in production it's always `fetchTicket`.
 */
export async function getTicketData(
  payload: ActionPayload,
  fetch: typeof fetchTicket = fetchTicket,
): Promise<Section<TicketData>> {
  const issueKey = normalizeIssueKey(payload?.issueKey);
  if (!issueKey) {
    return { ok: false, error: `"${String(payload?.issueKey)}" is not a Jira ticket key. Use a key like WHD-1.` };
  }
  const raw = await fetch(issueKey);
  if (!raw.issue.ok) {
    return { ok: false, error: `Couldn't load ${issueKey}: ${raw.issue.error}` };
  }
  return { ok: true, value: mapTicket(raw.issue.value, raw.comments, raw.remoteLinks) };
}

/**
 * The function manifest.yml points at. Forge calls it with (payload, context);
 * this wrapper passes only the payload, so the context never lands in `fetch`.
 */
export const getTicketDataAction = (payload: ActionPayload): Promise<Section<TicketData>> => getTicketData(payload);
