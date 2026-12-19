// The fictional Quillfern demo: who works there, what they wrote, and the
// tickets they worked on. Pure data: scripts/seed/index.ts creates it in
// Jira and Confluence. Everything here is made up.
//
// Text conventions:
// - Ticket descriptions and comments are plain text. A blank line starts a new
//   paragraph, and lines starting with "- " become a bullet list.
// - "@{maya}" is an @mention of that person.
// - Pages are Confluence storage format (simple HTML).
// - Dates in text tell the timeline; Jira stamps everything with the day the
//   seed runs, because the APIs can't backdate.

export type PersonKey = 'you' | 'maya' | 'tom' | 'alex';

export interface Person {
  key: PersonKey;
  /** Name of the SEED_<X>_EMAIL / SEED_<X>_TOKEN settings, or null for you. */
  envName: string | null;
  role: string;
}

export const people: Person[] = [
  { key: 'you', envName: null, role: 'New engineer on the team' },
  { key: 'maya', envName: 'MAYA', role: 'Senior engineer, owns the delivery service' },
  { key: 'tom', envName: 'TOM', role: 'Engineering manager' },
  { key: 'alex', envName: 'ALEX', role: 'Platform engineer, owns the data layer and upstream APIs' },
];

export const space = { key: 'QENG', name: 'Quillfern Engineering' };

export interface PageSeed {
  title: string;
  /** Confluence storage format. "{{GOAL_URL}}" is replaced with SEED_GOAL_URL. */
  body: string;
}

export const GOAL_PAGE = 'Goal: 99.9% reliable webhook delivery by Q1';
export const DESIGN_PAGE = 'Webhook delivery v2: design';
export const DECISION_PAGE = 'Decision: webhook retry policy';
export const API_V3_PAGE = 'Payments API v3: event schema changes';
export const RUNBOOK_PAGE = 'Runbook: dead-letter queue';
export const WEBHOOKS_101_PAGE = 'Webhooks 101 for new engineers';

export const pages: PageSeed[] = [
  {
    title: GOAL_PAGE,
    body: `<p><strong>Owner:</strong> Tom. <strong>Target:</strong> March 31, 2027.</p>
<p>Tracked in Atlassian Goals: <a href="{{GOAL_URL}}">99.9% reliable webhook delivery by Q1</a>.</p>
<h2>Why</h2>
<p>Merchants build their order flows on our webhooks. In November two large merchants missed order.paid events during short outages on their side, because we make one delivery attempt and then drop the event. Missed webhooks are now our most common support escalation.</p>
<h2>What success looks like</h2>
<ul>
<li>At least 99.9% of webhook events reach the merchant within 1 hour, measured monthly.</li>
<li>No event is silently dropped: anything we can't deliver goes to a dead-letter queue that merchants can replay.</li>
<li>Merchants can see every delivery attempt in a delivery log.</li>
</ul>
<h2>Work</h2>
<p>Epic WHD-2, "Reliable webhook delivery", in the Webhook Delivery project.</p>`,
  },
  {
    title: DESIGN_PAGE,
    body: `<p><strong>Author:</strong> Maya. <strong>Status:</strong> Approved, Nov 28, 2026.</p>
<h2>Today</h2>
<p>The delivery worker takes an event off the queue, POSTs it to the merchant's endpoint with a 5 second timeout, logs the result and moves on. A failed attempt is never retried.</p>
<h2>Proposal</h2>
<ul>
<li>Record every attempt in a new <code>delivery_attempts</code> table (WHD-3): event, attempt number, status code, latency, error.</li>
<li>On failure, schedule the next attempt on a delayed queue instead of retrying inside the worker, so slow merchants can't hold worker slots.</li>
<li>After the last attempt, move the event to a dead-letter queue (DLQ) that merchants can replay.</li>
<li>Sign each request with an HMAC of the payload so merchants can verify it came from us.</li>
</ul>
<h2>Options we rejected</h2>
<ul>
<li><strong>Retrying inside the worker.</strong> Simple, but one merchant with a 30 second outage would tie up a worker for minutes. Alex measured this in the Nov 8 incident.</li>
<li><strong>Unlimited retries.</strong> See the retry policy decision.</li>
</ul>
<h2>Open questions</h2>
<ul>
<li>How many attempts, and how far apart? Decided Dec 3, see "${DECISION_PAGE}".</li>
</ul>`,
  },
  {
    title: DECISION_PAGE,
    body: `<p><strong>Decided:</strong> Dec 3, 2026, by Tom and Maya. <strong>Ticket:</strong> WHD-1.</p>
<h2>Decision</h2>
<p>We retry a failed webhook delivery <strong>3 times</strong>: after <strong>1 minute</strong>, <strong>10 minutes</strong> and <strong>1 hour</strong>. If the third retry fails, the event goes to the dead-letter queue, where the merchant can replay it.</p>
<h2>Why only 3 retries</h2>
<ul>
<li><strong>They catch almost everything.</strong> Maya looked at 30 days of failed deliveries: 96% of failing endpoints were back within 1 hour, so a retry at 1 hour succeeds for nearly all of them.</li>
<li><strong>Longer retries hurt everyone else.</strong> In the Nov 8 incident a large merchant was down for 6 hours. Retrying for 24 hours, as some merchants asked, would have kept about 2 million events in the queue and delayed deliveries to healthy merchants.</li>
<li><strong>Nothing is lost.</strong> Events that fail all 3 retries go to the DLQ instead of being dropped, so merchants with long outages replay them when they're back.</li>
</ul>
<h2>Options considered</h2>
<ul>
<li>5 retries over 24 hours: rejected, queue growth during long outages.</li>
<li>Retries until the merchant fixes their endpoint: rejected, unbounded queue.</li>
</ul>
<h2>Revisit when</h2>
<p>The customer-facing delivery log shows merchants regularly recovering between 1 and 6 hours.</p>`,
  },
  {
    title: API_V3_PAGE,
    body: `<p><strong>Author:</strong> Alex. <strong>Rollout:</strong> January 12, 2027.</p>
<h2>What changes</h2>
<p>The payments team is moving our events to Payments API v3. Two changes affect webhook delivery:</p>
<ul>
<li><strong>Signatures include the delivery time.</strong> The <code>Quillfern-Signature</code> header becomes an HMAC of the timestamp and the payload, and merchants reject signatures older than 5 minutes.</li>
<li><strong>Payloads are versioned.</strong> Events carry <code>"version": "3"</code> and amounts move from cents to a decimal string.</li>
</ul>
<h2>Impact on retries</h2>
<p>Today the worker signs an event once, when it's first queued. With v3, a retry sent 10 minutes or 1 hour later would carry a stale signature and be rejected by every merchant. Retries must be signed again at each attempt.</p>
<h2>Tickets</h2>
<ul>
<li>Adapt payloads and signing to v3 (Alex).</li>
<li>Bug: signature check fails for retried events (Maya, now with the retry work).</li>
</ul>`,
  },
  {
    title: RUNBOOK_PAGE,
    body: `<p><strong>Owner:</strong> Maya.</p>
<h2>When an alert fires</h2>
<p>The "dead-lettered webhooks" alert fires when more than 500 events enter the DLQ in 15 minutes. That usually means one merchant's endpoint is down.</p>
<ol>
<li>Open the delivery dashboard and group DLQ events by merchant.</li>
<li>If one merchant accounts for most of them, check their endpoint status. Don't replay until it answers.</li>
<li>Replay with <code>qf-webhooks replay --merchant &lt;id&gt; --since &lt;time&gt;</code>. Replays go through the normal 3-retry policy.</li>
<li>If many merchants are affected, suspect our side: check the delivery worker and the delayed queue first.</li>
</ol>
<h2>Never</h2>
<ul>
<li>Never delete DLQ events; merchants rely on replaying them.</li>
</ul>`,
  },
  {
    title: WEBHOOKS_101_PAGE,
    body: `<p>Start here if you're new to the Webhook Delivery team.</p>
<h2>Concepts</h2>
<ul>
<li><strong>Event:</strong> something that happened in a merchant's account, such as order.paid.</li>
<li><strong>Endpoint:</strong> the merchant's URL we POST events to.</li>
<li><strong>Delivery attempt:</strong> one POST. Recorded in the delivery_attempts table.</li>
<li><strong>Retry:</strong> a later attempt after a failure. We make 3, see "${DECISION_PAGE}".</li>
<li><strong>Dead-letter queue (DLQ):</strong> where events go after the last retry fails. Merchants can replay them.</li>
<li><strong>Signature:</strong> an HMAC header that proves an event came from us. Changes with Payments API v3.</li>
</ul>
<h2>Read next</h2>
<ol>
<li>${GOAL_PAGE}</li>
<li>${DESIGN_PAGE}</li>
<li>${DECISION_PAGE}</li>
<li>${API_V3_PAGE}</li>
</ol>
<h2>Who to ask</h2>
<ul>
<li>Delivery service and retries: Maya (moving to the payments squad in January).</li>
<li>Database and upstream APIs: Alex.</li>
<li>Priorities and deadlines: Tom.</li>
</ul>`,
  },
];

export type Status = 'To Do' | 'In Progress' | 'Done';
export type IssueType = 'Epic' | 'Story' | 'Task' | 'Bug' | 'Subtask';

export interface CommentSeed {
  author: PersonKey;
  text: string;
}

export interface LinkSeed {
  type: 'Blocks' | 'Relates';
  /** Summary of the other ticket. "Blocks" means this ticket blocks that one. */
  to: string;
}

export interface TicketSeed {
  /** Set for the tickets that already exist on the demo site. */
  key?: string;
  summary: string;
  type: IssueType;
  status: Status;
  assignee: PersonKey | null;
  reporter: PersonKey;
  /** YYYY-MM-DD */
  due: string | null;
  /** Summary of the parent ticket; it must appear earlier in the list. */
  parent?: string;
  description: string;
  links?: LinkSeed[];
  /** Titles of pages in `pages`. */
  pages?: string[];
  comments?: CommentSeed[];
}

const EPIC = 'Reliable webhook delivery';
const HERO = 'Retry failed webhook deliveries';
const ATTEMPTS_TABLE = 'Add delivery attempts table';
const DLQ = 'Dead-letter queue for undeliverable webhooks';
const V3_ADAPT = 'Adapt webhook payloads and signing to Payments API v3';
const V3_BUG = 'Signature check fails for retried events under Payments API v3';
const DUPLICATES = 'Duplicate deliveries when the worker restarts mid-retry';
const DELIVERY_LOG = 'Customer-facing delivery log';

export const tickets: TicketSeed[] = [
  {
    key: 'WHD-2',
    summary: EPIC,
    type: 'Epic',
    status: 'In Progress',
    assignee: 'tom',
    reporter: 'tom',
    due: '2027-03-31',
    description:
      'Deliver at least 99.9% of webhook events within 1 hour, and never drop one silently. Supports the Q1 goal "99.9% reliable webhook delivery by Q1".\n\nScope: retries, a dead-letter queue, a delivery log for merchants, and the Payments API v3 migration for webhooks.',
    pages: [GOAL_PAGE],
  },
  {
    key: 'WHD-3',
    summary: ATTEMPTS_TABLE,
    type: 'Task',
    status: 'Done',
    assignee: 'alex',
    reporter: 'maya',
    due: '2026-12-05',
    parent: EPIC,
    description:
      'Create the delivery_attempts table from the v2 design: one row per attempt with event, attempt number, status code, latency and error. Partition by month.',
    links: [{ type: 'Blocks', to: HERO }],
    pages: [DESIGN_PAGE],
    comments: [
      { author: 'alex', text: 'The migration needs a DB review because of the table size. Partitioning by month, review booked for Dec 9.' },
      { author: 'alex', text: 'Review passed and the migration ran in production on Dec 12. @{maya} the table is live, WHD-1 is unblocked.' },
    ],
  },
  {
    key: 'WHD-1',
    summary: HERO,
    type: 'Task',
    status: 'In Progress',
    assignee: 'you',
    reporter: 'tom',
    due: '2027-01-15',
    parent: EPIC,
    description:
      'When a webhook delivery fails, retry it instead of dropping the event, and move it to the dead-letter queue after the last retry.\n\nPolicy and reasoning: see "Decision: webhook retry policy". Design: "Webhook delivery v2: design".',
    links: [{ type: 'Relates', to: V3_ADAPT }],
    pages: [DESIGN_PAGE, DECISION_PAGE, API_V3_PAGE],
    comments: [
      { author: 'tom', text: 'Nov 24: Two large merchants missed order.paid webhooks this month during short outages on their side. We make one attempt and drop the event. Opening this under the reliability epic; it is the biggest piece of the Q1 goal.' },
      { author: 'maya', text: 'Nov 25: Confirmed. The worker POSTs once with a 5 second timeout, logs the failure and moves on. Two options:\n- retry inside the worker\n- schedule retries on a delayed queue' },
      { author: 'alex', text: 'Nov 26: Retrying inside the worker held worker slots for minutes in the Nov 8 incident. I would go with the delayed queue.' },
      { author: 'maya', text: 'Nov 27: Agreed. Design written up in "Webhook delivery v2: design": delayed queue, an attempts table, and a dead-letter queue at the end.' },
      { author: 'tom', text: 'Dec 1: Design approved. How many retries? A few merchants asked for 24 hours of retries.' },
      { author: 'maya', text: 'Dec 2: Looked at 30 days of failures: 96% of failing endpoints were back within 1 hour. Retries at 1 minute, 10 minutes and 1 hour catch nearly all of them. 24 hours of retries would have kept about 2 million events queued during the Nov 8 outage.' },
      { author: 'tom', text: 'Dec 3: Decision: 3 retries (1 minute, 10 minutes, 1 hour), then the dead-letter queue. @{maya} please write it up so we stop re-arguing it.' },
      { author: 'maya', text: 'Dec 3: Written up: "Decision: webhook retry policy". Short version: 3 retries catch almost everything, longer retries back up the queue for everyone, and nothing is lost because of the DLQ.' },
      { author: 'maya', text: 'Dec 4: Blocked. I need the delivery_attempts table (WHD-3) to record attempts before I can schedule retries.' },
      { author: 'alex', text: 'Dec 8: WHD-3 needs a DB review because of the table size. Booked for Dec 9.' },
      { author: 'tom', text: 'Dec 11: Still blocked a week in. Is there a workaround?' },
      { author: 'maya', text: 'Dec 11: Not a safe one. Without the table a worker restart loses the retry schedule.' },
      { author: 'alex', text: 'Dec 12: WHD-3 is done and the table is live.' },
      { author: 'maya', text: 'Dec 15: Unblocked after almost two weeks. The backoff scheduler subtask is merged.' },
      { author: 'maya', text: 'Dec 16: Found duplicate deliveries when a worker restarts mid-retry. Fixed with an idempotency key per attempt.' },
      { author: 'alex', text: 'Dec 16: Heads-up: Payments API v3 rolls out Jan 12. Signatures will include the delivery time and merchants reject signatures older than 5 minutes. Details in "Payments API v3: event schema changes".' },
      { author: 'maya', text: 'Dec 17: That breaks retries: we sign once when the event is queued, so a retry 10 minutes later carries a stale signature. We need to sign again on every attempt. Opened a bug.' },
      { author: 'tom', text: 'Dec 17: Our due date is Jan 15 and v3 lands Jan 12, so this is at risk. Re-signing on retry comes first.' },
      { author: 'maya', text: 'Dec 18: I move to the payments squad on Monday, so I am handing this to @{you}. Left to do:\n- stop after 3 attempts (subtask)\n- the re-signing bug\n- hand events to the DLQ' },
      { author: 'you', text: 'Dec 18: Thanks @{maya}, picking it up. Reading the design and decision pages first.' },
      { author: 'alex', text: 'Dec 19: @{you} the v3 payload work overlaps with re-signing. Happy to pair on it this week.' },
    ],
  },
  {
    summary: 'Exponential backoff scheduler for retries',
    type: 'Subtask',
    status: 'Done',
    assignee: 'maya',
    reporter: 'maya',
    due: '2026-12-15',
    parent: HERO,
    description: 'Schedule retry attempts on the delayed queue at 1 minute, 10 minutes and 1 hour after a failure.',
  },
  {
    summary: 'Stop retrying after the third attempt',
    type: 'Subtask',
    status: 'In Progress',
    assignee: 'you',
    reporter: 'maya',
    due: '2027-01-08',
    parent: HERO,
    description: 'After the third failed retry, stop scheduling attempts and hand the event to the dead-letter queue.',
    comments: [{ author: 'maya', text: 'Most of the code is in the scheduler already; this needs the hand-off to the DLQ and tests.' }],
  },
  {
    summary: DLQ,
    type: 'Story',
    status: 'In Progress',
    assignee: 'maya',
    reporter: 'tom',
    due: '2027-01-22',
    parent: EPIC,
    description:
      'As a merchant, I want events you could not deliver kept in a dead-letter queue, so I can replay them after an outage instead of losing them.',
    links: [{ type: 'Relates', to: HERO }],
    pages: [RUNBOOK_PAGE],
    comments: [
      { author: 'tom', text: 'Merchants must be able to replay; never delete DLQ events.' },
      { author: 'maya', text: 'Storage is done. The replay command is the remaining piece.' },
    ],
  },
  {
    summary: 'DLQ replay command',
    type: 'Subtask',
    status: 'To Do',
    assignee: 'alex',
    reporter: 'maya',
    due: '2027-01-22',
    parent: DLQ,
    description: 'qf-webhooks replay --merchant <id> --since <time>. Replays go through the normal retry policy.',
  },
  {
    summary: V3_ADAPT,
    type: 'Task',
    status: 'To Do',
    assignee: 'alex',
    reporter: 'alex',
    due: '2027-01-08',
    parent: EPIC,
    description:
      'Payments API v3 rolls out Jan 12: signatures include the delivery time, and amounts become decimal strings. Update the payload builder and the signing code.',
    links: [{ type: 'Blocks', to: V3_BUG }],
    pages: [API_V3_PAGE],
    comments: [
      { author: 'alex', text: 'The payments team confirmed Jan 12 for the rollout, no flag to stay on v2.' },
      { author: 'tom', text: 'This plus the retry re-signing bug are the critical path for the epic in January.' },
    ],
  },
  {
    summary: V3_BUG,
    type: 'Bug',
    status: 'To Do',
    assignee: 'you',
    reporter: 'maya',
    due: '2027-01-12',
    parent: EPIC,
    description:
      'Under Payments API v3, a retry sent more than 5 minutes after the event was queued carries a stale signature, and merchants reject it. Retries must be signed again at each attempt.',
    links: [{ type: 'Relates', to: HERO }],
    pages: [API_V3_PAGE],
    comments: [
      { author: 'maya', text: 'Repro: queue an event, fail the first attempt, wait for the 10 minute retry. The merchant test endpoint rejects it with "signature expired".' },
    ],
  },
  {
    summary: DUPLICATES,
    type: 'Bug',
    status: 'Done',
    assignee: 'maya',
    reporter: 'alex',
    due: '2026-12-17',
    parent: EPIC,
    description: 'If a worker restarts after sending an attempt but before recording it, the attempt is sent again and the merchant gets the event twice.',
    links: [{ type: 'Relates', to: HERO }],
    comments: [{ author: 'maya', text: 'Fixed with an idempotency key per attempt, sent as the Quillfern-Delivery-Id header. Merchants can dedupe on it.' }],
  },
  {
    summary: 'Alert on dead-lettered webhooks',
    type: 'Task',
    status: 'To Do',
    assignee: 'maya',
    reporter: 'tom',
    due: '2027-01-29',
    parent: EPIC,
    description: 'Page the on-call engineer when more than 500 events enter the DLQ within 15 minutes.',
    links: [{ type: 'Relates', to: DLQ }],
    pages: [RUNBOOK_PAGE],
  },
  {
    summary: DELIVERY_LOG,
    type: 'Story',
    status: 'To Do',
    assignee: 'alex',
    reporter: 'tom',
    due: '2027-02-26',
    parent: EPIC,
    description: 'As a merchant, I want to see every delivery attempt for my events, so I can tell whether a missing event is on your side or mine.',
    links: [{ type: 'Relates', to: ATTEMPTS_TABLE }],
    comments: [{ author: 'tom', text: 'This is also how we will know whether the 3-retry policy needs revisiting.' }],
  },
  {
    summary: 'Webhook delivery SLO dashboard',
    type: 'Story',
    status: 'In Progress',
    assignee: 'tom',
    reporter: 'tom',
    due: '2027-01-29',
    parent: EPIC,
    description: 'Track the share of events delivered within 1 hour, per month, against the 99.9% goal.',
    pages: [GOAL_PAGE],
  },
  {
    summary: 'Load test the retry worker at 10x traffic',
    type: 'Task',
    status: 'To Do',
    assignee: 'alex',
    reporter: 'tom',
    due: '2027-02-12',
    parent: EPIC,
    description: 'Simulate a 6 hour outage of a large merchant at 10x normal traffic and check queue depth and delivery delay for everyone else.',
    links: [{ type: 'Relates', to: HERO }],
  },
  {
    summary: 'Document retry behaviour for merchants',
    type: 'Task',
    status: 'To Do',
    assignee: 'you',
    reporter: 'tom',
    due: '2027-01-29',
    parent: EPIC,
    description: 'Public docs: the 3-retry schedule, the Quillfern-Delivery-Id header for deduping, and how to replay from the dead-letter queue.',
    pages: [DECISION_PAGE, WEBHOOKS_101_PAGE],
  },
];
