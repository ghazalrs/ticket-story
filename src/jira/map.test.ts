import { describe, expect, it } from 'vitest';
import issue from './__fixtures__/issue.json';
import comments from './__fixtures__/comments.json';
import remoteLinks from './__fixtures__/remotelinks.json';
import {
  mapLink,
  mapTicket,
  type JiraCommentPage,
  type JiraIssue,
  type JiraRemoteLinks,
} from './map';

const ok = <T>(value: T) => ({ ok: true as const, value });
const failed = { ok: false as const, error: 'Request failed: 500' };

const fullTicket = () =>
  mapTicket(issue as JiraIssue, ok(comments as JiraCommentPage), ok(remoteLinks as JiraRemoteLinks));

describe('mapTicket', () => {
  it('maps the ticket fields', () => {
    const ticket = fullTicket();
    expect(ticket).toMatchObject({
      key: 'WHD-1',
      summary: 'Retry failed webhook deliveries',
      type: 'Task',
      status: 'In Progress',
      assignee: 'Maya Okafor',
      reporter: 'Tom Lindqvist',
      created: '2026-12-01T10:00:00.000+0000',
      updated: '2026-12-17T16:30:00.000+0000',
    });
  });

  it('maps the parent with its type', () => {
    expect(fullTicket().parent).toEqual({
      key: 'WHD-10',
      summary: 'Reliable webhook delivery',
      status: 'In Progress',
      type: 'Epic',
    });
  });

  it('returns null parent and assignee when Jira has none', () => {
    const bare: JiraIssue = { key: 'WHD-5', fields: { summary: 'Bare', assignee: null } };
    const ticket = mapTicket(bare, ok({ total: 0, comments: [] }), ok([]));
    expect(ticket.parent).toBeNull();
    expect(ticket.assignee).toBeNull();
    expect(ticket.links).toEqual([]);
    expect(ticket.subtasks).toEqual([]);
  });

  it('words each link from this ticket\'s side', () => {
    expect(fullTicket().links).toEqual([
      { relationship: 'is blocked by', key: 'WHD-2', summary: 'Add delivery attempts table', status: 'Done' },
      { relationship: 'relates to', key: 'WHD-3', summary: 'Alert on dead-lettered webhooks', status: 'To Do' },
    ]);
  });

  it('maps subtasks', () => {
    expect(fullTicket().subtasks).toEqual([
      { key: 'WHD-4', summary: 'Write backoff schedule', status: 'To Do' },
    ]);
  });

  it('keeps the total and the newest 5 comments, newest first, as plain text', () => {
    const section = fullTicket().comments;
    expect(section.ok).toBe(true);
    if (!section.ok) return;
    expect(section.value.total).toBe(6);
    expect(section.value.latest.map((c) => c.created.slice(0, 10))).toEqual([
      '2026-12-07',
      '2026-12-06',
      '2026-12-05',
      '2026-12-04',
      '2026-12-03',
    ]);
    expect(section.value.latest[0]).toEqual({
      author: 'Tom Lindqvist',
      created: '2026-12-07T09:00:00.000+0000',
      text: '@Maya Okafor we retry only 3 times, see the decision page.\n- 1 minute\n- 10 minutes',
    });
  });

  it('keeps only Confluence remote links', () => {
    expect(fullTicket().confluencePages).toEqual({
      ok: true,
      value: [
        {
          title: 'Decision: webhook retry policy',
          url: 'https://example.atlassian.net/wiki/pages/viewpage.action?pageId=123',
        },
      ],
    });
  });

  it('passes on a failed comments or remote links call without losing the rest', () => {
    const ticket = mapTicket(issue as JiraIssue, failed, failed);
    expect(ticket.comments).toEqual(failed);
    expect(ticket.confluencePages).toEqual(failed);
    expect(ticket.links).toHaveLength(2);
  });
});

describe('mapLink', () => {
  it('returns null for a link with neither side', () => {
    expect(mapLink({ type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' } })).toBeNull();
  });
});
