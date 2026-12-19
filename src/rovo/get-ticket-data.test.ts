import { describe, expect, it, vi } from 'vitest';
import { getTicketData, normalizeIssueKey } from './get-ticket-data';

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

describe('getTicketData', () => {
  it('returns a validation error without calling Jira for a bad key', async () => {
    const fetch = vi.fn();
    const result = await getTicketData({ issueKey: 'not a key' }, fetch);
    expect(result).toEqual({ ok: false, error: '"not a key" is not a Jira ticket key. Use a key like WHD-1.' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports a ticket that cannot be loaded', async () => {
    const fetch = vi.fn().mockResolvedValue({
      issue: { ok: false, error: 'Jira returned 404 Not Found' },
      comments: { ok: false, error: '' },
      remoteLinks: { ok: false, error: '' },
    });
    const result = await getTicketData({ issueKey: 'WHD-9999' }, fetch);
    expect(fetch).toHaveBeenCalledWith('WHD-9999');
    expect(result).toEqual({ ok: false, error: "Couldn't load WHD-9999: Jira returned 404 Not Found" });
  });
});
