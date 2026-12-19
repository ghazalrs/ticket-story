import Resolver from '@forge/resolver';
import { fetchTicket } from '../jira/client';
import { mapTicket } from '../jira/map';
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

export const handler = resolver.getDefinitions();
