import { describe, expect, it } from 'vitest';
import { DECISION_PAGE, pages, people, tickets } from './data.ts';

const summaries = new Set(tickets.map((t) => t.summary));
const titles = new Set(pages.map((p) => p.title));
const personKeys = new Set(people.map((p) => p.key));

describe('seed data', () => {
  it('has about 15 tickets, exactly 1 epic and 6 pages', () => {
    expect(tickets.length).toBeGreaterThanOrEqual(13);
    expect(tickets.length).toBeLessThanOrEqual(17);
    expect(tickets.filter((t) => t.type === 'Epic')).toHaveLength(1);
    expect(pages).toHaveLength(6);
  });

  it('has unique ticket summaries, page titles and fixed keys', () => {
    expect(summaries.size).toBe(tickets.length);
    expect(titles.size).toBe(pages.length);
    const keys = tickets.flatMap((t) => (t.key ? [t.key] : []));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps WHD-1 to WHD-3 as the hero ticket, the epic and the blocker', () => {
    const byKey = (key: string) => tickets.find((t) => t.key === key);
    expect(byKey('WHD-1')?.summary).toBe('Retry failed webhook deliveries');
    expect(byKey('WHD-2')?.type).toBe('Epic');
    expect(byKey('WHD-3')?.links).toContainEqual({ type: 'Blocks', to: 'Retry failed webhook deliveries' });
  });

  it('lists every parent before its children, and only subtasks have non-epic parents', () => {
    tickets.forEach((ticket, index) => {
      if (!ticket.parent) return;
      const parentIndex = tickets.findIndex((t) => t.summary === ticket.parent);
      expect(parentIndex, `${ticket.summary} -> parent ${ticket.parent}`).toBeGreaterThanOrEqual(0);
      expect(parentIndex, `${ticket.summary} must come after its parent`).toBeLessThan(index);
      const parent = tickets[parentIndex];
      if (parent.type !== 'Epic') expect(ticket.type, ticket.summary).toBe('Subtask');
    });
    for (const subtask of tickets.filter((t) => t.type === 'Subtask')) {
      expect(subtask.parent, subtask.summary).toBeDefined();
    }
  });

  it('points every link and page reference at something that exists', () => {
    for (const ticket of tickets) {
      for (const link of ticket.links ?? []) {
        expect(summaries.has(link.to), `${ticket.summary} -> ${link.to}`).toBe(true);
        expect(link.to, `${ticket.summary} links to itself`).not.toBe(ticket.summary);
      }
      for (const page of ticket.pages ?? []) expect(titles.has(page), `${ticket.summary} -> ${page}`).toBe(true);
    }
  });

  it('has no duplicate links between the same two tickets', () => {
    const seen = new Set<string>();
    for (const ticket of tickets) {
      for (const link of ticket.links ?? []) {
        const pair = link.type === 'Relates' ? [ticket.summary, link.to].sort().join(' | ') : `${ticket.summary} -> ${link.to}`;
        const id = `${link.type}: ${pair}`;
        expect(seen.has(id), id).toBe(false);
        seen.add(id);
      }
    }
  });

  it('uses only known people, and all four appear', () => {
    const used = new Set<string>();
    for (const ticket of tickets) {
      for (const key of [ticket.assignee, ticket.reporter, ...(ticket.comments ?? []).map((c) => c.author)]) {
        if (key === null) continue;
        expect(personKeys.has(key), `${ticket.summary}: ${key}`).toBe(true);
        used.add(key);
      }
      for (const comment of ticket.comments ?? []) {
        for (const [, mentioned] of comment.text.matchAll(/@\{(\w+)\}/g)) {
          expect(personKeys.has(mentioned as never), `${ticket.summary}: @${mentioned}`).toBe(true);
        }
      }
    }
    expect([...used].sort()).toEqual([...personKeys].sort());
  });

  it('uses all three statuses and valid due dates', () => {
    expect(new Set(tickets.map((t) => t.status))).toEqual(new Set(['To Do', 'In Progress', 'Done']));
    for (const ticket of tickets) {
      if (ticket.due) expect(ticket.due, ticket.summary).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('gives WHD-1 at least 15 comments', () => {
    expect(tickets.find((t) => t.key === 'WHD-1')?.comments?.length ?? 0).toBeGreaterThanOrEqual(15);
  });

  it('answers "Why do we retry only 3 times?" on the decision page', () => {
    const body = pages.find((p) => p.title === DECISION_PAGE)?.body ?? '';
    for (const fact of ['3 times', '1 minute', '10 minutes', '1 hour', 'dead-letter queue', '96%']) {
      expect(body, fact).toContain(fact);
    }
  });
});
