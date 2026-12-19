import { describe, expect, it } from 'vitest';
import { jiraIssueAri, summarizeSchema, summarizeTicketGraph } from './teamwork-graph';

describe('jiraIssueAri', () => {
  it('uses the cloud id and the numeric issue id', () => {
    expect(jiraIssueAri('abc-123', '10001')).toBe('ari:cloud:jira:abc-123:issue/10001');
  });
});

describe('summarizeTicketGraph', () => {
  it('lists goals and related tickets', () => {
    const summary = summarizeTicketGraph({
      data: {
        goals: { edges: [{ node: { __typename: 'AtlassianGoal', id: 'ari:goal/1' } }] },
        related: {
          edges: [
            { node: { __typename: 'JiraWorkItem', id: 'ari:issue/2', title: 'Reliable webhook delivery' } },
            { node: { __typename: 'JiraWorkItem', id: 'ari:issue/3', title: 'Add delivery attempts table' } },
            null,
          ],
        },
      },
    });
    expect(summary.goals).toEqual({ count: 1, items: ['AtlassianGoal: ari:goal/1'] });
    expect(summary.related.count).toBe(2);
    expect(summary.related.items[1]).toBe('JiraWorkItem: Add delivery attempts table');
    expect(summary.errors).toEqual([]);
  });

  it('reports GraphQL errors and treats missing data as empty', () => {
    const summary = summarizeTicketGraph({ data: null, errors: [{ message: 'Field not found' }, {}] });
    expect(summary.goals.count).toBe(0);
    expect(summary.related.count).toBe(0);
    expect(summary.errors).toEqual(['Field not found', 'Unknown GraphQL error']);
  });
});

describe('summarizeSchema', () => {
  it('lists field names per type, null when a type is unknown', () => {
    const summary = summarizeSchema({
      data: { workItem: { fields: [{ name: 'id' }, { name: 'summary' }] }, goal: null },
    });
    expect(summary).toEqual({ workItemFields: ['id', 'summary'], goalFields: null, errors: [] });
  });

  it('reports errors when introspection is blocked', () => {
    expect(summarizeSchema({ errors: [{ message: 'Introspection disabled' }] }).errors).toEqual(['Introspection disabled']);
  });
});
