import Resolver from '@forge/resolver';
import { runLlmProbe, type LlmProbeResult } from '../probes/llm';
import { runTeamworkGraphProbe, type GraphProbeResult } from '../probes/teamwork-graph';
import { normalizeIssueKey } from '../rovo/get-ticket-data';

// Backend for the "Ticket Story checks" admin page. Each resolver runs one
// probe and returns its result for the page to show. The page is a
// jira:adminPage, so only Jira admins can open it.
const resolver = new Resolver();

/** Teamwork Graph probe for the ticket key typed on the page. */
resolver.define('checkTeamworkGraph', async ({ payload, context }): Promise<GraphProbeResult> => {
  const issueKey = normalizeIssueKey((payload as { issueKey?: unknown }).issueKey);
  if (!issueKey) return { ok: false, error: 'Enter a ticket key like WHD-1.' };
  // The site's cloud id is part of every ARI; Forge puts it in the context.
  const cloudId: unknown = context.cloudId;
  if (typeof cloudId !== 'string' || cloudId === '') return { ok: false, error: 'No cloudId in the Forge context.' };
  return runTeamworkGraphProbe(issueKey, cloudId);
});

/** Forge LLMs probe. Each call is billed, so the page asks before calling. */
resolver.define('checkLlm', async (): Promise<LlmProbeResult> => runLlmProbe());

export const checksHandler = resolver.getDefinitions();
