import { describe, expect, it } from 'vitest';
import { buildSources, type StoryInput } from '../story/sources';
import { findCloudId, normalizeIssueKey, toActionSources } from './sources';

describe('normalizeIssueKey', () => {
  it('accepts and cleans Jira keys', () => {
    expect(normalizeIssueKey('WHD-1')).toBe('WHD-1');
    expect(normalizeIssueKey('  whd-12 ')).toBe('WHD-12');
  });
  it('rejects anything else', () => {
    for (const input of ['not a key', 'WHD', '1-WHD', 'WHD-1; DROP', '', 42, undefined, null]) {
      expect(normalizeIssueKey(input)).toBeNull();
    }
  });
});

describe('toActionSources', () => {
  const input: StoryInput = {
    issue: {
      key: 'WHD-1',
      summary: 'Retry failed webhook deliveries',
      type: 'Task',
      status: 'In Progress',
      assignee: null,
      reporter: 'Tom',
      created: '2026-11-24T10:00:00.000+0000',
      updated: '2026-12-19T10:00:00.000+0000',
      dueDate: null,
      description: '',
      resolved: false,
      resolvedAt: null,
    },
    related: [],
    pages: [{ title: 'Decision: webhook retry policy', url: 'https://site/wiki/p/42', pageId: '42', text: 'We retry 3 times.' }],
    comments: [{ id: '101', author: 'Alex', created: '2026-12-19T09:00:00.000+0000', text: 'Happy to pair.' }],
  };

  it('gives each source a label, a URL and its text', () => {
    const sources = toActionSources(buildSources(input), 'https://example.atlassian.net');
    expect(sources.map(({ n, label, url }) => ({ n, label, url }))).toEqual([
      { n: 1, label: 'WHD-1', url: 'https://example.atlassian.net/browse/WHD-1' },
      { n: 2, label: 'Decision: webhook retry policy', url: 'https://site/wiki/p/42' },
      { n: 3, label: 'Alex, Dec 19', url: 'https://example.atlassian.net/browse/WHD-1?focusedCommentId=101' },
    ]);
    expect(sources[2].text).toBe('Happy to pair.');
  });
});

describe('findCloudId', () => {
  it('reads the payload context, the context, or the install ARI', () => {
    expect(findCloudId({ context: { cloudId: 'a1' } }, {})).toBe('a1');
    expect(findCloudId({}, { cloudId: 'b2' })).toBe('b2');
    expect(findCloudId({}, { installContext: 'ari:cloud:jira::site/4aa9a7a8-8369-4124-9632-9a7ddfb3ae81' })).toBe(
      '4aa9a7a8-8369-4124-9632-9a7ddfb3ae81',
    );
    expect(findCloudId(undefined, undefined)).toBeNull();
  });
});
