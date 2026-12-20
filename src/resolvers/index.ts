import Resolver from '@forge/resolver';
import { fetchTicket } from '../jira/client';
import { mapTicket } from '../jira/map';
import { getStoryForViewer } from '../story/service';
import type { StoryResult } from '../story/types';
import type { Section, TicketData } from '../types';

// Resolvers are backend functions the panel calls with `invoke` from @forge/bridge.
const resolver = new Resolver();

/**
 * Returns the TicketData for the ticket the panel is open on.
 * The ticket key comes from the Forge context, never from the payload,
 * so the panel can't be pointed at another ticket.
 */
resolver.define('getTicketData', async ({ context }): Promise<Section<TicketData>> => {
  const issueKey: unknown = context.extension?.issue?.key;
  if (typeof issueKey !== 'string' || issueKey === '') {
    return { ok: false, error: 'This panel is not open on a Jira ticket.' };
  }

  const raw = await fetchTicket(issueKey);
  if (!raw.issue.ok) {
    return { ok: false, error: `Couldn't load ${issueKey}: ${raw.issue.error}` };
  }
  return { ok: true, value: mapTicket(raw.issue.value, raw.comments, raw.remoteLinks) };
});

/**
 * Writes the ticket's story with Forge LLMs. Billed per call, so the panel
 * only calls it when the user presses "Tell the story".
 * Like getTicketData, the key comes from the context, not the payload.
 */
resolver.define('getStory', async ({ payload, context }): Promise<Section<StoryResult>> => {
  const issueKey: unknown = context.extension?.issue?.key;
  if (typeof issueKey !== 'string' || issueKey === '') {
    return { ok: false, error: 'This panel is not open on a Jira ticket.' };
  }
  const cloudId: unknown = context.cloudId;
  if (typeof cloudId !== 'string' || cloudId === '') {
    return { ok: false, error: 'No cloudId in the Forge context.' };
  }
  // payload.refresh is true when the user pressed Refresh.
  const refresh = (payload as { refresh?: unknown } | undefined)?.refresh === true;
  return getStoryForViewer(issueKey, cloudId, refresh);
});

export const handler = resolver.getDefinitions();
