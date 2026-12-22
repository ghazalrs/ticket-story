// Teamwork Graph probe: asks the graph what is connected to one Jira ticket.
//
// Teamwork Graph is Atlassian's map of how objects relate across products
// (tickets, goals, pages, people...). Forge apps query it with GraphQL through
// `api.asUser().requestTeamworkGraph`. Two rules from the docs shape this file:
//   - New apps may only use *curated* queries (named GraphQL fields such as
//     `jiraWorkItemGoals`), not raw Cypher.
//   - Every object type a query reads needs a `read:graph:*` scope in
//     manifest.yml. A missing scope is NOT an error: the graph quietly leaves
//     those objects out, so an empty result can mean "no data" or "no scope".
//
// Docs: https://developer.atlassian.com/platform/teamwork-graph/curated-queries/

import api, { route } from '@forge/api';
import { GOALS_QUERY } from '../story/goals';

/**
 * Builds the ARI (Atlassian Resource Identifier) the graph uses for a ticket.
 * It needs the numeric issue id (for example 10001), not the key (WHD-1).
 */
export function jiraIssueAri(cloudId: string, issueId: string): string {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

/**
 * One GraphQL document with two curated fields:
 *   - goals: Atlassian Goals the ticket is linked to (scope read:graph:goal:atlassian)
 *   - related: the ticket's parent, children and blockers (scope read:graph:issue:jira)
 * Results are Relay-style connections: edges -> node, where node is a union,
 * so each field selects members with `... on Type`.
 */
export const TICKET_GRAPH_QUERY = `
query ticketStory_ticketGraph($ari: ID!) {
  goals: jiraWorkItemGoals(id: $ari, first: 25) {
    edges { node { __typename ... on AtlassianGoal { id } } }
  }
  related: jiraWorkItemHierarchy(id: $ari, kinds: [PARENT, CHILD, BLOCKS, BLOCKED_BY], first: 25) {
    edges { node { __typename ... on JiraWorkItem { id } } }
  }
}`;

/**
 * Asks the graph's schema which fields a work item and a goal have.
 * The first probe run showed the docs were wrong about `JiraWorkItem.title`,
 * so Phase 2 picks field names from this answer instead of guessing.
 * Sent as its own request: if introspection is blocked, the main query still runs.
 */
export const SCHEMA_QUERY = `
query ticketStory_schema {
  workItem: __type(name: "JiraWorkItem") { fields { name } }
  goal: __type(name: "AtlassianGoal") { fields { name } }
}`;

/** The schema answer, reduced to field names per type (missing type -> null). */
export interface SchemaResponse {
  data?: {
    workItem?: { fields?: Array<{ name: string }> | null } | null;
    goal?: { fields?: Array<{ name: string }> | null } | null;
  } | null;
  errors?: Array<{ message?: string }> | null;
}

export interface SchemaSummary {
  workItemFields: string[] | null;
  goalFields: string[] | null;
  errors: string[];
}

/** Pure: lists field names per type, plus any errors. Unit-tested. */
export function summarizeSchema(response: SchemaResponse): SchemaSummary {
  const names = (type: { fields?: Array<{ name: string }> | null } | null | undefined) =>
    type?.fields ? type.fields.map((field) => field.name) : null;
  return {
    workItemFields: names(response.data?.workItem),
    goalFields: names(response.data?.goal),
    errors: (response.errors ?? []).map((error) => error.message ?? 'Unknown GraphQL error'),
  };
}

/** The scopes the query needs; kept here so the findings doc can quote them. */
export const TICKET_GRAPH_SCOPES = ['read:graph:issue:jira', 'read:graph:goal:atlassian'] as const;

/** A node as it comes back: always a type name, sometimes an id and a title. */
interface GraphNode {
  __typename?: string;
  id?: string;
  title?: string;
}

interface GraphConnection {
  edges?: Array<{ node?: GraphNode | null } | null> | null;
}

/** The JSON body requestTeamworkGraph returns. */
export interface TicketGraphResponse {
  data?: { goals?: GraphConnection | null; related?: GraphConnection | null } | null;
  errors?: Array<{ message?: string }> | null;
}

/** A plain summary of one field, for showing on the checks page. */
export interface GraphFieldSummary {
  count: number;
  items: string[];
}

export interface TicketGraphSummary {
  goals: GraphFieldSummary;
  related: GraphFieldSummary;
  errors: string[];
}

/** Turns one connection into a count and readable lines like "JiraWorkItem: Add delivery attempts table". */
function summarizeConnection(connection: GraphConnection | null | undefined): GraphFieldSummary {
  const nodes = (connection?.edges ?? [])
    .map((edge) => edge?.node)
    .filter((node): node is GraphNode => node != null);
  return {
    count: nodes.length,
    items: nodes.map((node) => `${node.__typename ?? 'Unknown'}: ${node.title ?? node.id ?? '(no id)'}`),
  };
}

/** Pure: summarizes a graph response, including GraphQL errors. Unit-tested. */
export function summarizeTicketGraph(response: TicketGraphResponse): TicketGraphSummary {
  return {
    goals: summarizeConnection(response.data?.goals),
    related: summarizeConnection(response.data?.related),
    errors: (response.errors ?? []).map((error) => error.message ?? 'Unknown GraphQL error'),
  };
}

/** What the probe returns to the checks page. */
export type GraphProbeResult =
  | {
      ok: true;
      issueKey: string;
      ari: string;
      httpStatus: number;
      summary: TicketGraphSummary;
      schema: SchemaSummary | { error: string };
      /** The raw answer to the story's GOALS_QUERY (story/goals.ts), or the error it threw. */
      goalDetails: unknown;
    }
  | { ok: false; error: string };

/** Runs the schema lookup; its failure is reported, never thrown. */
async function fetchSchema(): Promise<SchemaSummary | { error: string }> {
  try {
    const response = await api.asUser().requestTeamworkGraph(SCHEMA_QUERY);
    return summarizeSchema((await response.json()) as SchemaResponse);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Runs the story's GOALS_QUERY and returns its JSON as-is, so this page shows
 * exactly what the story reads. Sent on its own: one unknown field rejects a
 * whole GraphQL document. A failure is reported, never thrown.
 */
async function fetchGoalDetails(ari: string): Promise<unknown> {
  try {
    const response = await api.asUser().requestTeamworkGraph(GOALS_QUERY, { ari });
    return await response.json();
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Runs the probe for an issue key, as the current user.
 * Step 1 looks up the numeric issue id with the Jira REST API (read:jira-work);
 * step 2 sends the graph query with the ticket's ARI.
 */
export async function runTeamworkGraphProbe(issueKey: string, cloudId: string): Promise<GraphProbeResult> {
  try {
    const issueResponse = await api
      .asUser()
      .requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`, { headers: { Accept: 'application/json' } });
    if (!issueResponse.ok) {
      return { ok: false, error: `Jira returned ${issueResponse.status} for ${issueKey}` };
    }
    const issue = (await issueResponse.json()) as { id: string };
    const ari = jiraIssueAri(cloudId, issue.id);

    const graphResponse = await api.asUser().requestTeamworkGraph(TICKET_GRAPH_QUERY, { ari });
    const body = (await graphResponse.json()) as TicketGraphResponse;
    return {
      ok: true,
      issueKey,
      ari,
      httpStatus: graphResponse.status,
      summary: summarizeTicketGraph(body),
      schema: await fetchSchema(),
      goalDetails: await fetchGoalDetails(ari),
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
