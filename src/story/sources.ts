// Turns everything we know about a ticket into a numbered list of sources.
// The model may only make claims that cite these numbers, and the app checks
// every number it gets back (see parse.ts). Pure functions only: no Forge imports.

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
 * signals (when given), related tickets, linked pages, then comments oldest
 * first. Unit-tested.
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
