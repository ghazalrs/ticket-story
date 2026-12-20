// The data the Ticket Story panel shows for one Jira ticket.
// Built by the Rovo agent's get-ticket-data action from three Jira REST API responses.
// Later phases (story, progress, Q&A) start from this same object.

/** A Jira ticket referenced from the current one (parent, linked ticket, subtask). */
export interface TicketRef {
  key: string;
  summary: string;
  status: string;
  /** Present for the parent; omitted where Jira doesn't return it. */
  type?: string;
}

/** A Jira issue link, worded from the current ticket's side. */
export interface LinkedTicket extends TicketRef {
  /** For example "is blocked by", "blocks", "relates to". */
  relationship: string;
}

export interface CommentSummary {
  author: string;
  /** ISO 8601 timestamp from Jira. */
  created: string;
  /** Plain-text version of the comment body. */
  text: string;
}

export interface ConfluencePage {
  title: string;
  url: string;
}

/**
 * A section that loaded, or a note that it couldn't.
 * Comments and Confluence pages come from separate API calls; if one fails,
 * the rest of the panel still shows.
 */
export type Section<T> = { ok: true; value: T } | { ok: false; error: string };

export interface TicketData {
  key: string;
  summary: string;
  type: string;
  status: string;
  /** Display name, or null when unassigned. */
  assignee: string | null;
  reporter: string | null;
  created: string;
  updated: string;
  parent: TicketRef | null;
  links: LinkedTicket[];
  subtasks: TicketRef[];
  comments: Section<{ total: number; latest: CommentSummary[] }>;
  confluencePages: Section<ConfluencePage[]>;
}
