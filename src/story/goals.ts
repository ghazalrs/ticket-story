// Reads a ticket's Atlassian goals from the Teamwork Graph, as the current user.
//
// The graph links a Jira work item to the goals it contributes to (the
// "jira work item contributes to Atlassian goal" relationship, made in
// Atlassian Goals under the goal's Jira tab). The curated query
// `jiraWorkItemGoals` follows that link and returns each goal. Because the
// request uses asUser(), the graph only returns goals the viewer can see.
//
// Scopes: read:graph:issue:jira (the ticket) and read:graph:goal:atlassian (the goal).
// A missing scope returns no goals rather than an error, so the probe on the
// "Ticket Story checks" page is the place to confirm goals come back.

import api from '@forge/api';
import { parseGoals, type Goal, type GoalsResponse } from './sources';

/**
 * The goals a work item contributes to, with the fields the story needs.
 * Field names are from the AtlassianGoal object-type docs and were checked on
 * the demo site (an unknown field would reject the whole query).
 */
export const GOALS_QUERY = `
query ticketStory_goals($ari: ID!) {
  goals: jiraWorkItemGoals(id: $ari, first: 25) {
    edges { node { __typename ... on AtlassianGoal { id name url description } } }
  }
}`;

/**
 * The goals of one work item, as the current user. `via` says, from the story
 * ticket's side, where the goal was found ("this ticket" or "its parent WHD-2").
 * Throws when the graph answers with errors.
 */
export async function fetchGoals(workItemAri: string, via: string): Promise<Goal[]> {
  const response = await api.asUser().requestTeamworkGraph(GOALS_QUERY, { ari: workItemAri });
  return parseGoals((await response.json()) as GoalsResponse, workItemAri, via);
}
