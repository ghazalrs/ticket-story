// Gathers everything the story is written from, as the current user, so Jira
// and Confluence permissions apply to what the model sees.
//
// Calls (in parallel where possible):
//   1. Jira:  the issue (with description and due date), and the
//             parent's description                                 read:jira-work
//   2. Jira:  up to 50 newest comments                             read:jira-work
//   3. Jira:  remote links, to find linked Confluence pages        read:jira-work
//   4. Graph: the ticket's children (an epic's work items)         read:graph:issue:jira
//      then one Jira search for their summaries and statuses       read:jira-work
//   5. Graph: the Atlassian goals of the ticket and its parent     read:graph:issue:jira,
//                                                                  read:graph:goal:atlassian
//   6. Confluence: each linked page's body                         read:page:confluence
// A failed part is left out and noted; only a failed issue fetch is fatal.

import api, { route } from '@forge/api';
import { adfToText, type AdfNode } from '../jira/adf';
import { CONFLUENCE_APP_TYPE, mapLink, type JiraIssueLink } from '../jira/map';
import { jiraIssueAri } from '../probes/teamwork-graph';
import { fetchGoals } from './goals';
import { issueIdFromAri, MAX_COMMENTS, pageIdFromLink, storageToText, type Goal, type StoryInput } from './sources';

/** A Jira status with its category; category key "done" means resolved, whatever the name. */
interface JiraStatus {
  name?: string;
  statusCategory?: { key?: string };
}

interface IssueRef {
  /** The numeric issue id; Jira includes it on the parent, which the goals lookup needs. */
  id?: string;
  key: string;
  fields?: { summary?: string; status?: JiraStatus; issuetype?: { name?: string } };
}

const isDone = (status: JiraStatus | undefined) => status?.statusCategory?.key === 'done';

interface StoryIssue {
  id: string;
  key: string;
  fields: {
    summary?: string;
    description?: AdfNode | null;
    issuetype?: { name?: string };
    status?: JiraStatus;
    assignee?: { displayName?: string } | null;
    reporter?: { displayName?: string } | null;
    created?: string;
    updated?: string;
    duedate?: string | null;
    /** When the ticket was resolved; null while open. */
    resolutiondate?: string | null;
    parent?: IssueRef;
    issuelinks?: JiraIssueLink[];
    subtasks?: IssueRef[];
  };
}

const STORY_FIELDS = [
  'summary', 'description', 'issuetype', 'status', 'assignee', 'reporter',
  'created', 'updated', 'duedate', 'resolutiondate', 'parent', 'issuelinks', 'subtasks',
].join(',');

const CHILDREN_QUERY = `
query ticketStory_children($ari: ID!) {
  children: jiraWorkItemHierarchy(id: $ari, kinds: [CHILD], first: 25) {
    edges { node { __typename ... on JiraWorkItem { id } } }
  }
}`;

export type Gathered = { ok: true; input: StoryInput; notes: string[] } | { ok: false; error: string };

/** GET as the user and parse JSON; throws with the status on failure. */
async function jiraJson<T>(path: ReturnType<typeof route>, init?: { method: string; body: string }): Promise<T> {
  const response = await api.asUser().requestJira(path, {
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...init,
  });
  if (!response.ok) throw new Error(`Jira returned ${response.status}`);
  return (await response.json()) as T;
}

export async function gatherStoryInput(issueKey: string, cloudId: string | null): Promise<Gathered> {
  const notes: string[] = [];

  let issue: StoryIssue;
  try {
    issue = await jiraJson<StoryIssue>(route`/rest/api/3/issue/${issueKey}?fields=${STORY_FIELDS}`);
  } catch (error) {
    return { ok: false, error: `Couldn't load ${issueKey}: ${message(error)}` };
  }

  const [comments, pages, children, parentDescription, goals] = await Promise.all([
    fetchComments(issueKey).catch((error) => {
      notes.push(`Comments couldn't be read (${message(error)}).`);
      return [];
    }),
    fetchPages(issueKey, notes).catch((error) => {
      notes.push(`Linked pages couldn't be read (${message(error)}).`);
      return [];
    }),
    // No cloud id (possible in a Rovo action): skip Teamwork Graph; the caller notes it.
    (cloudId ? fetchChildren(cloudId, issue.id) : Promise.resolve([])).catch((error) => {
      notes.push(`Child work items couldn't be read (${message(error)}).`);
      return [];
    }),
    // The parent (usually an epic) explains the goal; its description isn't in the issue response.
    issue.fields.parent
      ? fetchDescription(issue.fields.parent.key).catch((error) => {
          notes.push(`The parent's description couldn't be read (${message(error)}).`);
          return '';
        })
      : Promise.resolve(''),
    cloudId ? gatherGoals(cloudId, issue, notes) : Promise.resolve([]),
  ]);

  const fields = issue.fields;
  const related: StoryInput['related'] = [];
  const ref = (relationship: string, ticket: IssueRef) => ({
    relationship,
    key: ticket.key,
    summary: ticket.fields?.summary ?? '',
    status: ticket.fields?.status?.name ?? 'Unknown',
    done: isDone(ticket.fields?.status),
  });
  if (fields.parent) {
    related.push({
      ...ref(`is part of ${fields.parent.fields?.issuetype?.name ?? 'parent'}`, fields.parent),
      description: parentDescription,
    });
  }
  for (const link of fields.issuelinks ?? []) {
    const linked = mapLink(link);
    // mapLink keeps the status name only; the category comes from the raw link.
    const other = (link.inwardIssue ?? link.outwardIssue) as IssueRef | undefined;
    if (linked) {
      related.push({
        relationship: linked.relationship,
        key: linked.key,
        summary: linked.summary,
        status: linked.status,
        done: isDone(other?.fields?.status),
      });
    }
  }
  for (const subtask of fields.subtasks ?? []) related.push(ref('has subtask', subtask));
  // Subtasks are also children in the graph; list each ticket once.
  const known = new Set(related.map((ticket) => ticket.key));
  for (const child of children) if (!known.has(child.key)) related.push({ ...child, relationship: 'has child work item' });

  return {
    ok: true,
    notes,
    input: {
      issue: {
        key: issue.key,
        summary: fields.summary ?? '',
        type: fields.issuetype?.name ?? 'Unknown',
        status: fields.status?.name ?? 'Unknown',
        assignee: fields.assignee?.displayName ?? null,
        reporter: fields.reporter?.displayName ?? null,
        created: fields.created ?? '',
        updated: fields.updated ?? '',
        dueDate: fields.duedate ?? null,
        description: adfToText(fields.description),
        resolved: isDone(fields.status),
        resolvedAt: fields.resolutiondate ?? null,
      },
      comments,
      related,
      pages,
      goals,
    },
  };
}

/**
 * The Atlassian goals of this ticket and of its parent (a story's goal is
 * usually linked on its epic), deduped by goal id. Each lookup that fails is
 * noted and left out, so a graph error never blocks the story.
 */
async function gatherGoals(cloudId: string, issue: StoryIssue, notes: string[]): Promise<Goal[]> {
  const lookups: { ari: string; via: string }[] = [{ ari: jiraIssueAri(cloudId, issue.id), via: 'this ticket' }];
  const parent = issue.fields.parent;
  if (parent?.id) lookups.push({ ari: jiraIssueAri(cloudId, parent.id), via: `its parent ${parent.key}` });

  const results = await Promise.all(
    lookups.map(({ ari, via }) =>
      fetchGoals(ari, via).catch((error) => {
        notes.push(`Goals linked to ${via} couldn't be read (${message(error)}).`);
        return [];
      }),
    ),
  );
  // The ticket's own link wins over the parent's when both name the same goal.
  const byId = new Map<string, Goal>();
  for (const goal of results.flat()) if (!byId.has(goal.id)) byId.set(goal.id, goal);
  return [...byId.values()];
}

/** One ticket's description as plain text. */
async function fetchDescription(issueKey: string): Promise<string> {
  const issue = await jiraJson<{ fields: { description?: AdfNode | null } }>(
    route`/rest/api/3/issue/${issueKey}?fields=description`,
  );
  return adfToText(issue.fields.description);
}

/** The newest MAX_COMMENTS comments, returned oldest first. */
async function fetchComments(issueKey: string): Promise<StoryInput['comments']> {
  const page = await jiraJson<{ comments: { id: string; author?: { displayName?: string }; created: string; body?: AdfNode }[] }>(
    route`/rest/api/3/issue/${issueKey}/comment?orderBy=-created&maxResults=${String(MAX_COMMENTS)}`,
  );
  return page.comments
    .map((comment) => ({
      id: comment.id,
      author: comment.author?.displayName ?? 'Unknown',
      created: comment.created,
      text: adfToText(comment.body),
    }))
    .reverse();
}

/** Linked Confluence pages with their text; a page that can't be read keeps its title only. */
async function fetchPages(issueKey: string, notes: string[]): Promise<StoryInput['pages']> {
  type RemoteLink = { globalId?: string; application?: { type?: string }; object?: { url?: string; title?: string } };
  const links = await jiraJson<RemoteLink[]>(route`/rest/api/3/issue/${issueKey}/remotelink`);
  const confluence = links.filter((link) => link.application?.type === CONFLUENCE_APP_TYPE && link.object?.url);

  return Promise.all(
    confluence.map(async (link) => {
      const title = link.object?.title || link.object?.url || 'Untitled page';
      const url = link.object?.url ?? '';
      const pageId = pageIdFromLink(link.globalId, url);
      if (!pageId) {
        notes.push(`No page id for "${title}"; only its title was used.`);
        return { title, url, pageId: null, text: null };
      }
      try {
        const response = await api
          .asUser()
          .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`, { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error(`Confluence returned ${response.status}`);
        const page = (await response.json()) as { body?: { storage?: { value?: string } } };
        return { title, url, pageId, text: storageToText(page.body?.storage?.value ?? '') };
      } catch (error) {
        notes.push(`"${title}" couldn't be read (${message(error)}); only its title was used.`);
        return { title, url, pageId, text: null };
      }
    }),
  );
}

/** Child work items from Teamwork Graph, with summaries from one Jira search. */
async function fetchChildren(
  cloudId: string,
  issueId: string,
): Promise<{ key: string; summary: string; status: string; done: boolean }[]> {
  const response = await api.asUser().requestTeamworkGraph(CHILDREN_QUERY, { ari: jiraIssueAri(cloudId, issueId) });
  const body = (await response.json()) as {
    data?: { children?: { edges?: Array<{ node?: { id?: string } | null } | null> | null } | null } | null;
    errors?: Array<{ message?: string }> | null;
  };
  if (body.errors?.length) throw new Error(body.errors.map((error) => error.message).join('; '));

  const ids = (body.data?.children?.edges ?? [])
    .map((edge) => (edge?.node?.id ? issueIdFromAri(edge.node.id) : null))
    .filter((id): id is string => id !== null);
  if (ids.length === 0) return [];

  const search = await jiraJson<{ issues: IssueRef[] }>(route`/rest/api/3/search/jql`, {
    method: 'POST',
    body: JSON.stringify({ jql: `id in (${ids.join(',')}) ORDER BY key ASC`, fields: ['summary', 'status'], maxResults: 50 }),
  });
  return search.issues.map((child) => ({
    key: child.key,
    summary: child.fields?.summary ?? '',
    status: child.fields?.status?.name ?? 'Unknown',
    done: isDone(child.fields?.status),
  }));
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
