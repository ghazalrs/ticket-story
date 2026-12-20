import { describe, expect, it } from 'vitest';
import issue from './__fixtures__/issue.json';
import { mapLink, type JiraIssueLink } from './map';

describe('mapLink', () => {
  it("words each link from this ticket's side", () => {
    const links = (issue.fields.issuelinks as JiraIssueLink[]).map(mapLink);
    expect(links).toEqual([
      { relationship: 'is blocked by', key: 'WHD-2', summary: 'Add delivery attempts table', status: 'Done' },
      { relationship: 'relates to', key: 'WHD-3', summary: 'Alert on dead-lettered webhooks', status: 'To Do' },
    ]);
  });

  it('returns null for a link with neither side', () => {
    expect(mapLink({ type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' } })).toBeNull();
  });
});
