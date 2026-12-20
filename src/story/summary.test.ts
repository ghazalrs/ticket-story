import { describe, expect, it } from 'vitest';
import { datesLine, groupBySources, initials, shortDay } from './summary';
import type { SourceRef } from './types';
import type { StoryDates, TicketLink } from './types';

/** An open ticket due Jan 15, 26 days after the story was written. */
const open: StoryDates = { dueDate: '2027-01-15', daysLeft: 26, resolvedOn: null, daysLateAtResolution: null };
const blocker: TicketLink = { key: 'WHD-8', summary: 'Adapt payloads to v3', status: 'To Do' };

describe('datesLine', () => {
  it('shows the due date, days left and open blockers for an open ticket', () => {
    expect(datesLine(open, [])).toBe('Due Jan 15 · 26 days left · no open blockers');
    expect(datesLine({ ...open, daysLeft: 1 }, [blocker])).toBe('Due Jan 15 · 1 day left · 1 open blocker');
    expect(datesLine(open, [blocker, { ...blocker, key: 'WHD-9' }])).toBe(
      'Due Jan 15 · 26 days left · 2 open blockers',
    );
  });

  it('says when a ticket is due today or overdue', () => {
    expect(datesLine({ ...open, daysLeft: 0 }, [])).toBe('Due Jan 15 · due today · no open blockers');
    expect(datesLine({ ...open, daysLeft: -3 }, [])).toBe('Due Jan 15 · 3 days overdue · no open blockers');
  });

  it('handles a ticket with no due date', () => {
    expect(datesLine({ ...open, dueDate: null, daysLeft: null }, [blocker])).toBe('No due date · 1 open blocker');
  });

  it('says how early or late a resolved ticket finished, never days left or overdue', () => {
    const done: StoryDates = {
      dueDate: '2026-12-14',
      daysLeft: null,
      resolvedOn: '2026-12-18',
      daysLateAtResolution: 4,
    };
    expect(datesLine(done, [])).toBe('Finished 4 days late');
    expect(datesLine({ ...done, daysLateAtResolution: -2 }, [])).toBe('Finished 2 days early');
    expect(datesLine({ ...done, daysLateAtResolution: 0 }, [])).toBe('Finished on the due date');
    expect(datesLine({ ...done, dueDate: null, daysLateAtResolution: null }, [blocker])).toBe('Finished Dec 18');
    for (const late of [4, -2, 0, null]) {
      const line = datesLine({ ...done, daysLateAtResolution: late }, [blocker]);
      expect(line).not.toMatch(/left|overdue|blocker/);
    }
  });
});

describe('shortDay', () => {
  it('formats a day in UTC and leaves anything else alone', () => {
    expect(shortDay('2027-01-15')).toBe('Jan 15');
    expect(shortDay('soon')).toBe('soon');
  });
});

describe('initials', () => {
  it('takes the first letters of the first and last words', () => {
    expect(initials('Maya')).toBe('M');
    expect(initials('Ghazal Rafati')).toBe('GR');
    expect(initials('  ana maria de souza ')).toBe('AS');
    expect(initials('')).toBe('?');
  });
});

describe('groupBySources', () => {
  const page: SourceRef = { kind: 'page', title: 'Decision', url: 'https://x/p/1', pageId: '1' };
  const comment: SourceRef = {
    kind: 'comment',
    key: 'WHD-1',
    commentId: '7',
    author: 'A',
    created: '2026-12-19',
    text: 'hi',
  };

  it('joins neighbouring sentences with the same sources, in any order', () => {
    const groups = groupBySources([
      { text: 'One.', sources: [page, comment] },
      { text: 'Two.', sources: [comment, page] },
      { text: 'Three.', sources: [page, comment] },
    ]);
    expect(groups).toEqual([{ text: 'One. Two. Three.', sources: [page, comment] }]);
  });

  it('shows each source once per section', () => {
    const groups = groupBySources([
      { text: 'One.', sources: [page] },
      { text: 'Two.', sources: [comment] },
      { text: 'Three.', sources: [page] },
    ]);
    // "Three." isn't joined to "Two.", whose comment link it doesn't cite; its page link is already shown.
    expect(groups).toEqual([
      { text: 'One.', sources: [page] },
      { text: 'Two.', sources: [comment] },
      { text: 'Three.', sources: [] },
    ]);
  });

  it('ignores links to the current ticket, so they do not keep sentences apart', () => {
    const self: SourceRef = { kind: 'ticket', key: 'WHD-1' };
    const groups = groupBySources(
      [
        { text: 'Under v3, signatures include the time.', sources: [page] },
        { text: 'A later retry is rejected.', sources: [page, self] },
      ],
      'WHD-1',
    );
    expect(groups).toEqual([
      { text: 'Under v3, signatures include the time. A later retry is rejected.', sources: [page] },
    ]);
  });

  it('shows only the new source when a sentence cites one old and one new', () => {
    const groups = groupBySources([
      { text: 'One.', sources: [page] },
      { text: 'Two.', sources: [page, comment] },
    ]);
    expect(groups).toEqual([
      { text: 'One.', sources: [page] },
      { text: 'Two.', sources: [comment] },
    ]);
  });

  it('does not change the sentences passed in', () => {
    const input = [
      { text: 'One.', sources: [page] },
      { text: 'Two.', sources: [page] },
    ];
    groupBySources(input);
    expect(input[0].text).toBe('One.');
  });
});
