// Progress signals: hard facts the app computes itself, so the model never has
// to do date arithmetic. They become one numbered source (linked to the ticket)
// that the model cites when it judges progress. Pure, unit-tested.

import type { StoryInput } from './sources';
import type { TicketLink } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The relationship Jira's "Blocks" link type uses on the blocked ticket's side. */
export const BLOCKED_BY = 'is blocked by';

/** Relationships that make another ticket part of this ticket's work. */
const CHILD_RELATIONSHIPS = new Set(['has subtask', 'has child work item']);

export interface Signals {
  /** YYYY-MM-DD, UTC. */
  today: string;
  dueDate: string | null;
  /** Whole days from today to the due date; negative when overdue; null without a due date. */
  daysLeft: number | null;
  /** Jira's status category is "done". */
  resolved: boolean;
  /** YYYY-MM-DD the ticket was resolved, when known. */
  resolvedOn: string | null;
  /** Whole days the ticket finished after its due date (negative: early); null if unknown. */
  daysLateAtResolution: number | null;
  /** Whole days since the ticket was last updated; null if unknown. */
  daysSinceUpdate: number | null;
  /** "is blocked by" tickets that aren't done yet. */
  openBlockers: TicketLink[];
  openChildren: number;
  totalChildren: number;
}

/** Midnight UTC of a YYYY-MM-DD date, or NaN. */
function utcDay(date: string): number {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, (m ?? 1) - 1, d ?? 1);
}

export function computeSignals(input: StoryInput, now: Date): Signals {
  const today = now.toISOString().slice(0, 10);
  const { dueDate, updated, resolved, resolvedAt } = input.issue;

  // A resolved ticket has no "days left": compare the due date with the resolution date instead.
  const daysLeft = dueDate && !resolved ? Math.round((utcDay(dueDate) - utcDay(today)) / DAY_MS) : null;
  const resolvedOn = resolved && resolvedAt ? resolvedAt.slice(0, 10) : null;
  const daysLate = dueDate && resolvedOn ? Math.round((utcDay(resolvedOn) - utcDay(dueDate)) / DAY_MS) : null;
  const updatedMs = Date.parse(updated);
  const daysSinceUpdate = Number.isNaN(updatedMs) ? null : Math.max(0, Math.floor((now.getTime() - updatedMs) / DAY_MS));

  const openBlockers = input.related
    .filter((ticket) => ticket.relationship === BLOCKED_BY && !ticket.done)
    .map(({ key, summary, status }) => ({ key, summary, status }));
  const children = input.related.filter((ticket) => CHILD_RELATIONSHIPS.has(ticket.relationship));

  return {
    today,
    dueDate,
    daysLeft: daysLeft !== null && Number.isNaN(daysLeft) ? null : daysLeft,
    resolved,
    resolvedOn,
    daysLateAtResolution: daysLate !== null && Number.isNaN(daysLate) ? null : daysLate,
    daysSinceUpdate,
    openBlockers,
    openChildren: children.filter((child) => !child.done).length,
    totalChildren: children.length,
  };
}

/** The signals as plain sentences, for the source body. Unit-tested. */
export function signalsText(signals: Signals): string {
  const due =
    signals.dueDate === null
      ? 'There is no due date.'
      : signals.resolved
        ? resolvedDueText(signals)
        : signals.daysLeft === null
          ? `Due ${signals.dueDate}.`
          : signals.daysLeft >= 0
        ? `Due ${signals.dueDate}: ${signals.daysLeft} day(s) from today.`
            : `Due ${signals.dueDate}: overdue by ${-signals.daysLeft} day(s).`;
  const blockers =
    signals.openBlockers.length === 0
      ? 'Open blockers: none.'
      : `Open blockers: ${signals.openBlockers.map((b) => `${b.key} "${b.summary}" (${b.status})`).join('; ')}.`;
  return [
    `Today is ${signals.today}.`,
    due,
    signals.resolved ? `Resolved: yes${signals.resolvedOn ? `, on ${signals.resolvedOn}` : ''}.` : 'Resolved: no.',
    signals.daysSinceUpdate === null ? 'Last update: unknown.' : `Last updated ${signals.daysSinceUpdate} day(s) ago.`,
    blockers,
    signals.totalChildren === 0
      ? 'No subtasks or child work items.'
      : `Subtasks and child work items: ${signals.openChildren} of ${signals.totalChildren} still open.`,
  ].join('\n');
}

/** The due-date line for a resolved ticket: how early or late it finished, never "overdue". */
function resolvedDueText(signals: Signals): string {
  const late = signals.daysLateAtResolution;
  if (late === null) return `Due ${signals.dueDate}.`;
  if (late > 0) return `Due ${signals.dueDate}: finished ${late} day(s) after the due date.`;
  if (late < 0) return `Due ${signals.dueDate}: finished ${-late} day(s) before the due date.`;
  return `Due ${signals.dueDate}: finished on the due date.`;
}
