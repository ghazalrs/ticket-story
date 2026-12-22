// Small text helpers for the panel's verdict card and "Who to ask" rows.
// Pure and free of Forge imports, so the panel can import them and they can be
// unit-tested (summary.test.ts).

import type { SourceRef, StoryDates, StorySentence, TicketLink } from './types';

/** "Jan 15" from YYYY-MM-DD, in UTC so tests and users agree; the raw value if it isn't a date. */
export function shortDay(day: string): string {
  const date = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** "1 day" or "3 days". */
const days = (count: number) => `${count} day${count === 1 ? '' : 's'}`;

/**
 * The one-line summary under the verdict, built only from app-computed facts:
 *   open:     "Due Jan 15 · 26 days left · no open blockers"
 *   overdue:  "Due Jan 8 · 3 days overdue · 1 open blocker"
 *   undated:  "No due date · no open blockers"
 *   resolved: "Finished 4 days late" / "Finished 2 days early" / "Finished on the due date" / "Finished Dec 18"
 * A resolved ticket never shows "days left" or "overdue", and its blockers no longer matter.
 */
export function datesLine(dates: StoryDates, openBlockers: TicketLink[]): string {
  if (dates.resolvedOn !== null) {
    const late = dates.daysLateAtResolution;
    if (late === null) return `Finished ${shortDay(dates.resolvedOn)}`;
    if (late > 0) return `Finished ${days(late)} late`;
    if (late < 0) return `Finished ${days(-late)} early`;
    return 'Finished on the due date';
  }

  const parts: string[] = [];
  if (dates.dueDate === null) parts.push('No due date');
  else {
    parts.push(`Due ${shortDay(dates.dueDate)}`);
    if (dates.daysLeft !== null) {
      if (dates.daysLeft > 0) parts.push(`${days(dates.daysLeft)} left`);
      else if (dates.daysLeft === 0) parts.push('due today');
      else parts.push(`${days(-dates.daysLeft)} overdue`);
    }
  }
  const blockers = openBlockers.length;
  parts.push(blockers === 0 ? 'no open blockers' : `${blockers} open blocker${blockers === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

/** One or two capital letters for an avatar: "Maya" → "M", "Ghazal Rafati" → "GR". */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word !== '');
  if (words.length === 0) return '?';
  const first = words[0][0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1][0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

/** A stable id for one source, so two sentences' source lists can be compared. */
export function sourceId(ref: SourceRef): string {
  if (ref.kind === 'ticket') return `ticket:${ref.key}`;
  if (ref.kind === 'comment') return `comment:${ref.key}:${ref.commentId}`;
  if (ref.kind === 'goal') return `goal:${ref.id}`;
  return `page:${ref.pageId ?? ref.url}`;
}

/**
 * Prepares one section's sentences so each link shows at most once in it:
 *   - links to the ticket the panel is on (`currentKey`) are left out, as the panel never shows them;
 *   - a source already shown earlier in the section isn't shown again;
 *   - a sentence with nothing new to show joins the paragraph before it when that paragraph's links are all
 *     ones this sentence cites too, so the links under the paragraph still cover every sentence in it.
 *     Otherwise it stands alone, without links (they're shown above).
 * Unit-tested.
 */
export function groupBySources(sentences: StorySentence[], currentKey?: string): StorySentence[] {
  const shown = new Set<string>();
  const groups: StorySentence[] = [];
  for (const sentence of sentences) {
    const visible = sentence.sources.filter((ref) => !(ref.kind === 'ticket' && ref.key === currentKey));
    const visibleIds = new Set(visible.map(sourceId));
    const fresh = visible.filter((ref) => !shown.has(sourceId(ref)));
    for (const ref of fresh) shown.add(sourceId(ref));

    const last = groups[groups.length - 1];
    if (last && fresh.length === 0 && last.sources.every((ref) => visibleIds.has(sourceId(ref)))) {
      last.text = `${last.text} ${sentence.text}`;
    } else {
      // A copy, so the story or answer passed in is never changed.
      groups.push({ text: sentence.text, sources: fresh });
    }
  }
  return groups;
}
