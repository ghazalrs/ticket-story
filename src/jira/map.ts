// Pure helpers for Jira REST API responses. No Forge imports, so they run in
// unit tests without a Jira site. Used by story/gather.ts.

// ---- Shapes of the Jira responses we read (only the fields we use). ----

interface JiraIssueRef {
  key: string;
  fields?: { summary?: string; status?: { name?: string } };
}

export interface JiraIssueLink {
  type: { name: string; inward: string; outward: string };
  inwardIssue?: JiraIssueRef;
  outwardIssue?: JiraIssueRef;
}

/** A Jira issue link, worded from the current ticket's side. */
export interface LinkedTicket {
  /** For example "is blocked by", "blocks", "relates to". */
  relationship: string;
  key: string;
  summary: string;
  status: string;
}

// Jira's application type for links to Confluence pages.
export const CONFLUENCE_APP_TYPE = 'com.atlassian.confluence';

/**
 * A Jira issue link names the other ticket as either its inward or outward
 * issue. If the other ticket is the inward one, this ticket is on the inward
 * side of the relationship ("is blocked by"); otherwise the outward side ("blocks").
 * Unit-tested.
 */
export function mapLink(link: JiraIssueLink): LinkedTicket | null {
  const other = link.inwardIssue ?? link.outwardIssue;
  if (!other) return null;
  return {
    relationship: link.inwardIssue ? link.type.inward : link.type.outward,
    key: other.key,
    summary: other.fields?.summary ?? '',
    status: other.fields?.status?.name ?? 'Unknown',
  };
}
