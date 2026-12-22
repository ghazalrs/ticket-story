// Turns everything we know about a ticket into a numbered list of sources.
// The model may only make claims that cite these numbers, and the app checks
// every number it gets back (see parse.ts). Pure functions only: no Forge imports.

import { adfToText, type AdfNode } from '../jira/adf';
import { signalsText, type Signals } from './signals';
import type { SourceRef } from './types';

/** Longest page text kept per Confluence page, so the prompt stays small. */
export const MAX_PAGE_CHARS = 4000;

/** Longest comment text kept in a comment's source link (shown in the panel's comment window). */
export const MAX_COMMENT_TEXT = 3000;

/** Most comments read per ticket. If there are more, the newest are kept. */
export const MAX_COMMENTS = 50;

/** Everything gathered for one ticket (see gather.ts). */
export interface StoryInput {
  issue: {
    key: string;
    summary: string;
    type: string;
    status: string;
    assignee: string | null;
    reporter: string | null;
    created: string;
    updated: string;
    dueDate: string | null;
    description: string;
    /** Jira's status category is "done" (not the status name, which teams rename). */
    resolved: boolean;
    /** ISO timestamp of the resolution, when Jira has one. */
    resolvedAt: string | null;
  };
  /** Oldest first. */
  comments: { id: string; author: string; created: string; text: string }[];
  /** Parent, linked tickets, subtasks and children, each worded from this ticket's side. */
  related: {
    relationship: string;
    key: string;
    summary: string;
    status: string;
    /** Jira's status category is "done". */
    done: boolean;
    description?: string;
  }[];
  /** Linked Confluence pages; text is null when the page couldn't be read. */
  pages: { title: string; url: string; pageId: string | null; text: string | null }[];
  /**
   * Atlassian goals from the Teamwork Graph that this ticket or its parent contributes to. Optional so
   * callers and tests that don't read goals (and stories gathered without a cloud id) can leave it out.
   */
  goals?: Goal[];
}

/** One Atlassian goal, as the Teamwork Graph returns it (see GOALS_QUERY in goals.ts). */
export interface Goal {
  /** The goal's ARI, such as "ari:cloud:townsquare:<cloudId>:goal/<uuid>". */
  id: string;
  name: string;
  /** Where the goal opens, on home.atlassian.com. */
  url: string;
  /** Plain text; Goals stores it as an ADF document in a JSON string. */
  description: string;
  /** The ticket the goal was found on: this ticket's ARI, or its parent's. */
  workItemAri: string;
  /** Wording for the prompt, from this ticket's side: "this ticket" or "its parent WHD-2". */
  via: string;
}

/** One numbered source: what the panel links to, and the text the model reads. */
export interface Source {
  /** 1-based number the model cites. */
  n: number;
  ref: SourceRef;
  /** A short label for the prompt, such as "Comment by Maya on 2026-12-18". */
  heading: string;
  body: string;
}

/** YYYY-MM-DD part of an ISO timestamp (Jira's dates are already ISO). */
function day(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * Builds the numbered sources in a fixed order: the ticket, the progress
 * signals (when given), goals, related tickets, linked pages, then comments
 * oldest first. Unit-tested.
 */
export function buildSources(input: StoryInput, signals?: Signals): Source[] {
  const { issue } = input;
  const items: Omit<Source, 'n'>[] = [];

  items.push({
    ref: { kind: 'ticket', key: issue.key },
    heading: `This ticket, ${issue.key}`,
    body: [
      `Summary: ${issue.summary}`,
      `Type: ${issue.type}. Status: ${issue.status}.`,
      `Assignee: ${issue.assignee ?? 'Unassigned'}. Reporter: ${issue.reporter ?? 'Unknown'}.`,
      `Created: ${day(issue.created)}. Updated: ${day(issue.updated)}. Due: ${issue.dueDate ?? 'not set'}.`,
      `Description:\n${issue.description || '(none)'}`,
    ].join('\n'),
  });

  if (signals) {
    items.push({
      ref: { kind: 'ticket', key: issue.key },
      heading: `Progress signals for ${issue.key}, computed by the app`,
      body: signalsText(signals),
    });
  }

  // Goals come early: they are the strongest source for the story's "Goal" section.
  for (const goal of input.goals ?? []) {
    items.push({
      ref: { kind: 'goal', id: goal.id, name: goal.name, url: goal.url, workItemAri: goal.workItemAri },
      heading: `Atlassian goal "${goal.name}"`,
      body:
        `Linked in Atlassian Goals to ${goal.via}: ${issue.key} contributes to the goal "${goal.name}".` +
        (goal.description ? `\nGoal description:\n${truncate(goal.description)}` : ''),
    });
  }

  for (const ticket of input.related) {
    items.push({
      ref: { kind: 'ticket', key: ticket.key },
      heading: `Related ticket ${ticket.key}`,
      // The parent's description often states the goal (for example "99.9% delivery").
      body:
        `${issue.key} ${ticket.relationship} ${ticket.key}: "${ticket.summary}" (status: ${ticket.status}).` +
        (ticket.description ? `\nDescription of ${ticket.key}:\n${truncate(ticket.description)}` : ''),
    });
  }

  for (const page of input.pages) {
    const text = page.text === null ? '(The page text could not be read; only its title is known.)' : truncate(page.text);
    items.push({
      ref: { kind: 'page', title: page.title, url: page.url, pageId: page.pageId },
      heading: `Confluence page "${page.title}"`,
      body: text,
    });
  }

  for (const comment of input.comments.slice(-MAX_COMMENTS)) {
    items.push({
      ref: {
        kind: 'comment',
        key: issue.key,
        commentId: comment.id,
        author: comment.author,
        created: comment.created,
        text: comment.text.length > MAX_COMMENT_TEXT ? `${comment.text.slice(0, MAX_COMMENT_TEXT)}…` : comment.text,
      },
      heading: `Comment by ${comment.author} on ${day(comment.created)}`,
      body: comment.text || '(empty comment)',
    });
  }

  return items.map((item, index) => ({ ...item, n: index + 1 }));
}

function truncate(text: string): string {
  return text.length > MAX_PAGE_CHARS ? `${text.slice(0, MAX_PAGE_CHARS)}\n(page text cut here)` : text;
}

/**
 * Finds the Confluence page id in a Jira remote link. Links made by Jira's UI
 * carry it in globalId ("appId=...&pageId=123"); others only in the URL
 * (".../pages/123/Title" or "viewpage.action?pageId=123"). Unit-tested.
 */
export function pageIdFromLink(globalId: string | undefined, url: string | undefined): string | null {
  const fromGlobal = globalId?.match(/(?:^|&)pageId=(\d+)/);
  if (fromGlobal) return fromGlobal[1];
  const fromUrl = url?.match(/\/pages\/(\d+)(?:\/|$)/) ?? url?.match(/[?&]pageId=(\d+)/);
  return fromUrl ? fromUrl[1] : null;
}

/** The raw answer to GOALS_QUERY (goals.ts); every field may be missing. */
export interface GoalsResponse {
  data?: {
    goals?: {
      edges?: Array<{
        node?: { __typename?: string; id?: string; name?: string | null; url?: string | null; description?: string | null } | null;
      } | null> | null;
    } | null;
  } | null;
  errors?: Array<{ message?: string }> | null;
}

/**
 * Reads the goals out of a GOALS_QUERY answer. Nodes that aren't goals, or have
 * no id, name or URL, are skipped (a goal with no name can't be cited by name,
 * and one with no URL can't be opened). Throws on GraphQL errors, so the caller
 * can note that goals couldn't be read. Unit-tested.
 */
export function parseGoals(body: GoalsResponse, workItemAri: string, via: string): Goal[] {
  if (body.errors?.length) throw new Error(body.errors.map((error) => error.message).join('; '));
  const goals: Goal[] = [];
  for (const edge of body.data?.goals?.edges ?? []) {
    const node = edge?.node;
    if (!node || node.__typename !== 'AtlassianGoal' || !node.id || !node.name || !node.url) continue;
    goals.push({ id: node.id, name: node.name, url: node.url, description: goalDescription(node.description), workItemAri, via });
  }
  return goals;
}

/**
 * A goal's description is an ADF document stored as a JSON string. Returns its
 * plain text; text that isn't ADF JSON is kept as it is. Unit-tested via parseGoals.
 */
function goalDescription(raw: string | null | undefined): string {
  if (!raw) return '';
  try {
    const doc = JSON.parse(raw) as AdfNode;
    return doc && typeof doc === 'object' && doc.type === 'doc' ? adfToText(doc) : raw;
  } catch {
    return raw;
  }
}

/** The numeric Jira issue id at the end of a Teamwork Graph ARI, or null. */
export function issueIdFromAri(ari: string): string | null {
  const match = ari.match(/^ari:cloud:jira:[^:]+:issue\/(\d+)$/);
  return match ? match[1] : null;
}

/**
 * Confluence "storage format" is XHTML. For the model, plain text is enough:
 * block tags become line breaks, list items get "- ", other tags are removed,
 * and common entities are decoded. Unit-tested.
 */
export function storageToText(html: string): string {
  return html
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<(?:br|\/p|\/h[1-6]|\/tr|\/div|\/blockquote)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
