import Resolver from '@forge/resolver';
import { getStoryForViewer } from '../story/service';
import type { StoryResult } from '../story/types';
import type { Section } from '../types';

// Resolvers are backend functions the panel calls with `invoke` from @forge/bridge.
const resolver = new Resolver();

/**
 * Returns the ticket's story: the shared saved one when it's fresh and the
 * viewer may see it, otherwise a newly written one (see story/service.ts).
 * The panel calls it on open, and with `refresh: true` when Rewrite is pressed.
 * The ticket key comes from the Forge context, never from the payload, so the
 * panel can't be pointed at another ticket.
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
