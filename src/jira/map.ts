// Pure functions that turn Jira REST API responses into the panel's TicketData.
// No Forge imports here, so these run in unit tests without a Jira site.

import { adfToText, type AdfNode } from './adf';
import type {
  CommentSummary,
  ConfluencePage,
  LinkedTicket,
  Section,
  TicketData,
  TicketRef,
} from '../types';

// ---- Shapes of the Jira responses we read (only the fields we use). ----

interface JiraUser {
  displayName?: string;
}

interface JiraIssueFields {
  summary?: string;
  status?: { name?: string };
  issuetype?: { name?: string };
}

interface JiraIssueRef {
  key: string;
  fields?: JiraIssueFields;
}

export interface JiraIssueLink {
  type: { name: string; inward: string; outward: string };
  inwardIssue?: JiraIssueRef;
  outwardIssue?: JiraIssueRef;
}

/** GET /rest/api/3/issue/{key} with the fields listed in client.ts. */
export interface JiraIssue {
  key: string;
  fields: JiraIssueFields & {
    assignee?: JiraUser | null;
    reporter?: JiraUser | null;
    created?: string;
    updated?: string;
    parent?: JiraIssueRef;
    issuelinks?: JiraIssueLink[];
    subtasks?: JiraIssueRef[];
  };
}

/** GET /rest/api/3/issue/{key}/comment */
export interface JiraCommentPage {
  total: number;
  comments: { author?: JiraUser; created: string; body?: AdfNode | null }[];
}

/** GET /rest/api/3/issue/{key}/remotelink */
export type JiraRemoteLinks = {
  application?: { type?: string; name?: string };
  object?: { url?: string; title?: string };
}[];

/** The raw result of one API call: the response, or why it failed. */
export type Fetched<T> = Section<T>;

// Jira's application type for links to Confluence pages.
export const CONFLUENCE_APP_TYPE = 'com.atlassian.confluence';

/** How many of the newest comments the panel shows. */
export const LATEST_COMMENTS = 5;

// ---- Mapping ----

function toRef(issue: JiraIssueRef, withType = false): TicketRef {
  const ref: TicketRef = {
    key: issue.key,
    summary: issue.fields?.summary ?? '',
    status: issue.fields?.status?.name ?? 'Unknown',
  };
  if (withType) ref.type = issue.fields?.issuetype?.name ?? 'Unknown';
  return ref;
}

/**
 * A Jira issue link names the other ticket as either its inward or outward
 * issue. If the other ticket is the inward one, this ticket is on the inward
 * side of the relationship ("is blocked by"); otherwise the outward side ("blocks").
 */
export function mapLink(link: JiraIssueLink): LinkedTicket | null {
  if (link.inwardIssue) {
    return { relationship: link.type.inward, ...toRef(link.inwardIssue) };
  }
  if (link.outwardIssue) {
    return { relationship: link.type.outward, ...toRef(link.outwardIssue) };
  }
  return null;
}

export function mapComments(page: JiraCommentPage): { total: number; latest: CommentSummary[] } {
  const latest = [...page.comments]
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
    .slice(0, LATEST_COMMENTS)
    .map((comment) => ({
      author: comment.author?.displayName ?? 'Unknown',
      created: comment.created,
      text: adfToText(comment.body),
    }));
  return { total: page.total, latest };
}

/** Keeps only remote links that point to Confluence pages. */
export function mapConfluencePages(links: JiraRemoteLinks): ConfluencePage[] {
  return links
    .filter((link) => link.application?.type === CONFLUENCE_APP_TYPE && link.object?.url)
    .map((link) => ({
      title: link.object?.title || link.object?.url || '',
      url: link.object?.url ?? '',
    }));
}

function mapSection<T, R>(fetched: Fetched<T>, map: (value: T) => R): Section<R> {
  return fetched.ok ? { ok: true, value: map(fetched.value) } : fetched;
}

export function mapTicket(
  issue: JiraIssue,
  comments: Fetched<JiraCommentPage>,
  remoteLinks: Fetched<JiraRemoteLinks>,
): TicketData {
  const f = issue.fields;
  return {
    key: issue.key,
    summary: f.summary ?? '',
    type: f.issuetype?.name ?? 'Unknown',
    status: f.status?.name ?? 'Unknown',
    assignee: f.assignee?.displayName ?? null,
    reporter: f.reporter?.displayName ?? null,
    created: f.created ?? '',
    updated: f.updated ?? '',
    parent: f.parent ? toRef(f.parent, true) : null,
    links: (f.issuelinks ?? []).map(mapLink).filter((link): link is LinkedTicket => link !== null),
    subtasks: (f.subtasks ?? []).map((subtask) => toRef(subtask)),
    comments: mapSection(comments, mapComments),
    confluencePages: mapSection(remoteLinks, mapConfluencePages),
  };
}
