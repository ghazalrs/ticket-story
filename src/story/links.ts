// Labels and URLs for source links in the panel. Pure, unit-tested.
// The panel passes its own siteUrl (resolvers don't have one).

import type { SourceRef } from './types';

/** Short label shown after a sentence, such as "WHD-1", "Maya, Dec 18" or a page title. */
export function sourceLabel(ref: SourceRef): string {
  switch (ref.kind) {
    case 'ticket':
      return ref.key;
    case 'comment':
      return `${ref.author}, ${shortDate(ref.created)}`;
    case 'page':
      return ref.title;
    case 'goal':
      return ref.name;
  }
}

/** Where a source link goes. Comments open the ticket scrolled to that comment. */
export function sourceUrl(ref: SourceRef, siteUrl: string): string {
  switch (ref.kind) {
    case 'ticket':
      return `${siteUrl}/browse/${ref.key}`;
    case 'comment':
      return `${siteUrl}/browse/${ref.key}?focusedCommentId=${encodeURIComponent(ref.commentId)}`;
    case 'page':
    case 'goal':
      return ref.url;
  }
}

/** "Dec 18" from an ISO timestamp, in UTC so tests and users agree. */
function shortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
