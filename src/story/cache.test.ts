import { describe, expect, it } from 'vitest';
import { cacheKey, decide, hasCurrentShape, isStale, refsToCheck, writtenAgo, type CachedStory } from './cache-rules';
import { SECTION_TITLES, type Story } from './types';

const NOW = new Date('2026-12-19T15:00:00.000Z');
const UPDATED = '2026-12-19T10:00:00.000+0000';

/** A small story citing a ticket, a comment, two pages (one without an id), a goal and an open blocker. */
const story: Story = {
  progress: {
    verdict: 'At risk',
    reasons: [{ text: 'v3 lands Jan 12.', sources: [{ kind: 'page', title: 'v3', url: 'u', pageId: '7' }] }],
    whoToAsk: [{ name: 'Alex', text: 'pairing on v3',  sources: [{ kind: 'comment', key: 'WHD-1', commentId: '101', author: 'Alex', created: UPDATED, text: 'Happy to pair.' }] }],
    openBlockers: [],
  },
  dates: { dueDate: '2027-01-15', daysLeft: 27, resolvedOn: null, daysLateAtResolution: null },
  openBlockers: [{ key: 'WHD-8', summary: 'Adapt payloads', status: 'To Do' }],
  sections: SECTION_TITLES.map((title) => ({
    title,
    sentences:
      title === 'Goal'
        ? [
            { text: 'Deliver 99.9%.', sources: [{ kind: 'ticket', key: 'WHD-2' }, { kind: 'ticket', key: 'WHD-1' }] },
            {
              text: 'It serves the Q1 goal.',
              sources: [{ kind: 'goal', id: 'ari:goal/1', name: 'Q1 goal', url: 'https://home/goal', workItemAri: 'ari:issue/10001' }],
            },
            { text: 'Design.', sources: [{ kind: 'page', title: 'Design', url: 'u2', pageId: '7' }, { kind: 'page', title: 'Old', url: 'u3', pageId: null }] },
          ]
        : [],
  })),
  droppedSentences: 0,
  notes: [],
  model: 'claude-sonnet-5-5',
  inputTokens: null,
  outputTokens: null,
  durationMs: 4000,
  generatedAt: '2026-12-19T12:00:00.000Z',
};
const cached: CachedStory = { story, ticketUpdated: UPDATED };

describe('cacheKey', () => {
  it('uses the cache version and the issue id', () => expect(cacheKey('10000')).toBe('story:v6:10000'));
});

describe('isStale', () => {
  it('is fresh when the ticket is unchanged and it was written today (UTC)', () => {
    expect(isStale(cached, UPDATED, NOW)).toBe(false);
  });
  it('is stale when the ticket changed', () => {
    expect(isStale(cached, '2026-12-19T14:00:00.000+0000', NOW)).toBe(true);
  });
  it('is stale when written on an earlier UTC day, even if the ticket is unchanged', () => {
    expect(isStale(cached, UPDATED, new Date('2026-12-20T00:30:00.000Z'))).toBe(true);
  });
  it('is stale when the write time is unreadable', () => {
    expect(isStale({ ...cached, story: { ...story, generatedAt: 'nope' } }, UPDATED, NOW)).toBe(true);
  });
});

describe('refsToCheck', () => {
  it('collects cited tickets, comments, pages and goals, deduped, plus open blockers', () => {
    const refs = refsToCheck(story);
    expect(refs.ticketKeys.sort()).toEqual(['WHD-1', 'WHD-2', 'WHD-8']);
    expect(refs.commentIds).toEqual(['101']);
    // Page 7 is cited twice; the page without an id needs no check.
    expect(refs.pageIds).toEqual(['7']);
    // A goal is checked through the ticket it was found on.
    expect(refs.goals).toEqual([{ id: 'ari:goal/1', workItemAri: 'ari:issue/10001' }]);
  });
});

describe('decide', () => {
  it('writes and saves when nothing is cached', () => {
    expect(decide({ hasCached: false, stale: true, refresh: false, accessOk: null })).toBe('generate-and-save');
  });
  it('shows a fresh story the viewer may see', () => {
    expect(decide({ hasCached: true, stale: false, refresh: false, accessOk: true })).toBe('show');
  });
  it('rewrites and saves a stale story, or on refresh', () => {
    expect(decide({ hasCached: true, stale: true, refresh: false, accessOk: true })).toBe('generate-and-save');
    expect(decide({ hasCached: true, stale: false, refresh: true, accessOk: true })).toBe('generate-and-save');
  });
  it('never shows or replaces a fresh shared story for a viewer who fails the access check', () => {
    for (const refresh of [true, false]) {
      expect(decide({ hasCached: true, stale: false, refresh, accessOk: false })).toBe('generate-only');
    }
  });
  it('replaces a stale story even when the access check fails, since a deleted source fails it for everyone', () => {
    for (const refresh of [true, false]) {
      expect(decide({ hasCached: true, stale: true, refresh, accessOk: false })).toBe('generate-and-save');
    }
  });
});

describe('writtenAgo', () => {
  it('words the age of a story', () => {
    expect(writtenAgo('2026-12-19T14:59:40.000Z', NOW)).toBe('just now');
    expect(writtenAgo('2026-12-19T14:59:00.000Z', NOW)).toBe('1 minute ago');
    expect(writtenAgo('2026-12-19T14:48:00.000Z', NOW)).toBe('12 minutes ago');
    expect(writtenAgo('2026-12-19T12:00:00.000Z', NOW)).toBe('3 hours ago');
    expect(writtenAgo('2026-12-17T15:00:00.000Z', NOW)).toBe('2 days ago');
  });
});

describe('hasCurrentShape', () => {
  it('accepts a story with dates and named people', () => expect(hasCurrentShape(story)).toBe(true));

  it('rejects older shapes and junk', () => {
    const { dates: _dates, ...noDates } = story;
    expect(hasCurrentShape(noDates)).toBe(false);
    const unnamed = { ...story, progress: { ...story.progress!, whoToAsk: [{ text: 'Ask Alex.', sources: [] }] } };
    expect(hasCurrentShape(unnamed)).toBe(false);
    for (const junk of [null, undefined, 'story', 42]) expect(hasCurrentShape(junk)).toBe(false);
  });

  it('accepts a story without a judgment', () => expect(hasCurrentShape({ ...story, progress: null })).toBe(true));
});
