// Calls the Jira REST API as the current user, so Jira applies that user's
// own permissions. Needs the read:jira-work scope in manifest.yml.

import api, { route } from '@forge/api';
import type { Fetched, JiraCommentPage, JiraIssue, JiraRemoteLinks } from './map';
import { LATEST_COMMENTS } from './map';

// Only the issue fields the panel uses.
const ISSUE_FIELDS = [
  'summary',
  'status',
  'issuetype',
  'assignee',
  'reporter',
  'created',
  'updated',
  'parent',
  'issuelinks',
  'subtasks',
].join(',');

async function getJson<T>(path: ReturnType<typeof route>): Promise<Fetched<T>> {
  try {
    const response = await api.asUser().requestJira(path, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      return { ok: false, error: `Jira returned ${response.status} ${response.statusText}` };
    }
    return { ok: true, value: (await response.json()) as T };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export interface RawTicket {
  issue: Fetched<JiraIssue>;
  comments: Fetched<JiraCommentPage>;
  remoteLinks: Fetched<JiraRemoteLinks>;
}

/** Fetches the issue, its newest comments and its remote links in parallel. */
export async function fetchTicket(issueKey: string): Promise<RawTicket> {
  const [issue, comments, remoteLinks] = await Promise.all([
    getJson<JiraIssue>(route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`),
    getJson<JiraCommentPage>(
      route`/rest/api/3/issue/${issueKey}/comment?orderBy=-created&maxResults=${String(LATEST_COMMENTS)}`,
    ),
    getJson<JiraRemoteLinks>(route`/rest/api/3/issue/${issueKey}/remotelink`),
  ]);
  return { issue, comments, remoteLinks };
}
