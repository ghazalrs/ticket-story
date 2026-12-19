// A small client for the Jira and Confluence REST APIs on one site, authenticated
// with an Atlassian account email and a classic API token, plus helpers for
// turning the seed's plain text into Atlassian Document Format (ADF).

import { adfToText, type AdfNode } from '../../src/jira/adf.ts';

// No TypeScript parameter properties here: Node runs this file by stripping
// types, and it can't strip those.
export class AtlassianClient {
  readonly site: string;
  private readonly auth: string;

  constructor(site: string, email: string, token: string) {
    this.site = site;
    this.auth = 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64');
  }

  /** Sends one request and returns the parsed JSON body (undefined for empty bodies). */
  async request<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.site}${path}`, {
      method,
      headers: {
        Authorization: this.auth,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new RequestError(method, path, response.status, text);
    }
    return (text ? JSON.parse(text) : undefined) as T;
  }

  get<T = any>(path: string) {
    return this.request<T>('GET', path);
  }
}

export class RequestError extends Error {
  readonly status: number;

  constructor(method: string, path: string, status: number, body: string) {
    super(`${method} ${path} -> ${status}: ${body.slice(0, 500)}`);
    this.status = status;
  }
}

/** How to write "@{key}" mentions: the account ID and display name for each key. */
export type MentionLookup = (key: string) => { accountId: string; displayName: string };

function inline(text: string, mention: MentionLookup): AdfNode[] {
  const nodes: AdfNode[] = [];
  let last = 0;
  for (const match of text.matchAll(/@\{(\w+)\}/g)) {
    if (match.index > last) nodes.push({ type: 'text', text: text.slice(last, match.index) });
    const person = mention(match[1]);
    nodes.push({ type: 'mention', attrs: { id: person.accountId, text: `@${person.displayName}` } });
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push({ type: 'text', text: text.slice(last) });
  return nodes;
}

/**
 * Turns seed text into an ADF document: blank lines separate paragraphs,
 * lines starting with "- " form a bullet list, and other line breaks inside a
 * paragraph become hard breaks.
 */
export function textToAdf(text: string, mention: MentionLookup): AdfNode & { version: number } {
  const content: AdfNode[] = [];
  let paragraph: AdfNode[] | null = null;
  let list: AdfNode[] | null = null;

  const endParagraph = () => {
    if (paragraph) content.push({ type: 'paragraph', content: paragraph });
    paragraph = null;
  };
  const endList = () => {
    if (list) content.push({ type: 'bulletList', content: list });
    list = null;
  };

  for (const line of text.split('\n')) {
    if (line.trim() === '') {
      endParagraph();
      endList();
    } else if (line.startsWith('- ')) {
      endParagraph();
      list ??= [];
      list.push({ type: 'listItem', content: [{ type: 'paragraph', content: inline(line.slice(2), mention) }] });
    } else {
      endList();
      if (paragraph) paragraph.push({ type: 'hardBreak' });
      else paragraph = [];
      paragraph.push(...inline(line, mention));
    }
  }
  endParagraph();
  endList();
  return { type: 'doc', version: 1, content };
}

/** Plain text for comparing seed text with what Jira stores, ignoring whitespace differences. */
export function comparableText(doc: AdfNode | null | undefined): string {
  return adfToText(doc).replace(/\s+/g, ' ').trim();
}

/** Plain text of Confluence storage HTML, for comparing page bodies. */
export function comparableHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}
