# Spec: Demo seed script

Branch: `phase-1-seed-script`
Roadmap item: Seed script creates a fictional demo project: about 15 tickets, about 6 Confluence pages, 4 people, 1 goal

## Requirements

### Context

- The panel now shows a ticket's parent, linked tickets, subtasks, Confluence pages and comments (`specs/2026-12-18-raw-ticket-data.md`). Phase 2 turns that data into a story and a progress judgment, so it needs a project that has a story to tell.
- The demo site `ticketstory-demo.atlassian.net` has the team-managed Scrum project **Webhook Delivery** (`WHD`) with three test tickets: WHD-1 (Task, "Retry failed webhook deliveries"), WHD-2 (Epic, "Reliable webhook delivery", WHD-1's parent) and WHD-3 (Task, "Add delivery attempts table", blocks WHD-1). WHD-1 has 6 test comments and links a test page, "Decision: webhook retry policy", in your personal Confluence space. Issue types: Epic, Story, Task, Bug, Subtask.
- The site has one person (you), no Goals field in Jira, and Confluence spaces "MFS" (global) and your personal space. There is no `QENG` space yet.
- `scripts/create-test-data.ts` already creates test data with an API token from `.env`. This feature replaces it.
- The demo story (`specs/roadmap.md`): a new engineer opens WHD-1, which has many comments and links and no obvious reason to exist. Ticket Story should be able to tell that it supports the goal, that the design was decided in a linked doc, that it was blocked for two weeks by another ticket, and that it's now at risk because of an upstream API change. She asks, "Why do we retry only 3 times?" and the answer is on the decision page.
- Mission rules that apply: all data is fictional with no employer content (`specs/tech-stack.md`), and every claim must have a source, so each fact in the story has to exist in a ticket, comment or page.
- Company and names: **Quillfern** (fictional), Confluence space **Quillfern Engineering** (`QENG`), goal "99.9% reliable webhook delivery by Q1".

### In scope

- **People.** Three fictional teammates plus you:
  - **Maya**, senior engineer, owns the delivery service and made the retry decision.
  - **Tom**, engineering manager, reports most tickets.
  - **Alex**, platform engineer, owns the delivery attempts table and tracks the upstream payments API.
  - **You**, the new engineer in the demo.

  You invite three email-alias accounts (`<you>+maya`, `<you>+tom` and `<you>+alex` at your Gmail address) and accept each invite once. Their emails go in `.env`. The script looks up their account IDs by email and uses them as assignees, reporters and @mentions. An optional API token per teammate in `.env` lets the script post that teammate's comments as them; without one, their comments are posted as you, starting with "(Maya) ".
- **Goal.** You create one goal by hand in Atlassian Goals: "99.9% reliable webhook delivery by Q1". The script writes a **Goal** page in QENG with the same statement, which links to the Atlassian Goal when `SEED_GOAL_URL` is set in `.env`, and links that page from the epic.
- **Confluence.** The script creates the space **Quillfern Engineering** (`QENG`) and 6 pages:
  1. Goal: 99.9% reliable webhook delivery by Q1
  2. Webhook delivery v2: design
  3. Decision: webhook retry policy (3 attempts: 1 minute, 10 minutes, 1 hour, then dead-letter, and why)
  4. Payments API v3: event schema changes (the upstream change that puts WHD-1 at risk)
  5. Runbook: dead-letter queue
  6. Webhooks 101 for new engineers (concepts to read first)
- **Jira.** About 15 tickets in WHD: the epic, about 10 stories, tasks and bugs under it, and 2 or 3 subtasks. They include:
  - a mix of statuses (To Do, In Progress, Done),
  - assignees and reporters across the four people,
  - due dates,
  - "blocks" and "relates to" links. WHD-3 blocks WHD-1, and a ticket for the payments API v3 change relates to WHD-1,
  - remote links to the QENG pages they depend on, the same kind of link the panel already reads.
- **Hero ticket.** WHD-1 gets about 20 comments that tell the story in order: the problem, the design discussion, the retry decision (with a pointer to the decision page), the two-week block on WHD-3, and the payments API v3 risk. Other tickets get 0 to 4 comments each.
- **Reuse the test data.** WHD-1, WHD-2 and WHD-3 keep their keys and are rewritten to fit the story. The decision page is recreated in QENG. The test page in your personal space and WHD-1's link to it are removed.
- **Reruns are safe and converge.** The script owns the seeded tickets and pages. On each run it creates what's missing, updates what differs, and removes comments, issue links and remote links on seeded tickets that aren't in the seed data. A second run in a row changes nothing.
- **Output.** One line per action (`+` created, `~` updated, `-` removed, `=` unchanged) and a final count of each.
- **Data and engine are separate.** All content lives in `scripts/seed/data.ts` (pure data, no API calls). `scripts/seed/index.ts` reads it and talks to Jira and Confluence.
- A Vitest test checks the seed data for consistency.
- `scripts/` is type-checked too, with its own `scripts/tsconfig.json` (extends the root one, adds `@types/node`, `noEmit` and `.ts` import extensions so Node can run the files directly). `npm run typecheck` checks both.
- `scripts/create-test-data.ts` is deleted, and `.env.example` lists the new settings.

### Out of scope

- Inviting users and creating the Atlassian Goal. Both are manual steps, listed in the plan, because inviting needs inbox access and there's no Goals API we can rely on.
- Linking the Jira epic to the Atlassian Goal itself. Your site has no Goals field; the goal page carries the link instead.
- Backdated history. Jira and Confluence stamp everything with the day the script runs. The timeline ("blocked for two weeks", "decided on Dec 3") lives in the comment and page text, and in due dates.
- Sprints, story points, boards and dashboards.
- Bitbucket pull requests (stretch goal in the roadmap).
- Rovo, Teamwork Graph and Forge LLM access checks (next roadmap item).
- Any change to the Forge app (`src/`, `manifest.yml`).

### Decisions

| Decision | Choice | Reason |
| -------- | ------ | ------ |
| Teammates | 3 alias accounts you invite (Maya, Tom, Alex; first names only); the script looks them up by email | Real accounts show as assignees, reporters and mentions, so "who to ask" works |
| Comment authors | Each teammate's own token if set in `.env`, else posted as you with a "(Name) " prefix | Works without extra tokens; better with them |
| Goal | Created by hand in Atlassian Goals, plus a Goal page in QENG linked from the epic | No Goals field on the site; the page keeps the story's source chain intact |
| Old test data | Reuse WHD-1 to WHD-3 and rewrite them; remove the personal-space test page and its link | Keys stay stable; WHD-1 stays the hero ticket |
| Matching on reruns | Tickets by exact summary in WHD (WHD-1 to WHD-3 by key), pages by title in QENG, comments by their plain text (using `src/jira/adf.ts`) | No hidden IDs to store, and reruns find what they made |
| Ownership | The script removes comments, issue links and remote links on seeded tickets that aren't in the seed data | Reruns converge; WHD and QENG are demo-only |
| Content format | Comments and ticket descriptions written as short plain text in `data.ts` and turned into ADF; pages in Confluence storage format (simple HTML) | Easy to read and edit in one file |
| Statuses | Set with the Jira transitions API, choosing the transition whose target status has the wanted name | Team-managed workflows have no fixed transition IDs |
| Timeline | Stated in text and due dates, not in created dates | The APIs can't backdate |
| Settings | `.env`: `ATLASSIAN_SITE`, `ATLASSIAN_EMAIL`, `ATLASSIAN_API_TOKEN`, `SEED_MAYA_EMAIL`, `SEED_TOM_EMAIL`, `SEED_ALEX_EMAIL`, optional `SEED_MAYA_TOKEN`, `SEED_TOM_TOKEN`, `SEED_ALEX_TOKEN`, optional `SEED_GOAL_URL` | Secrets and personal emails stay out of git |
| Command | `npm run seed` (`node --env-file=.env scripts/seed/index.ts`) | One command to remember |
| Missing teammate | If a teammate's email isn't set or isn't found, the script stops before changing anything and says which | Half-seeded data with the wrong assignees is worse than none |

## Plan

### 1. Prepare

1. Confirm the current branch is `phase-1-seed-script` and the working tree is clean.
2. Check the current docs for: creating a Confluence space (v2 `POST /wiki/api/v2/spaces`, else v1), creating pages, Jira transitions, setting reporter and assignee, user search by email, and deleting comments and issue links.
3. Run `npm i -D @types/node`. Add `scripts/tsconfig.json` and run it from `npm run typecheck`, and add `"seed": "node --env-file=.env scripts/seed/index.ts"` to `package.json`.

### 2. You: manual setup

1. Invite three alias accounts to the site with Jira and Confluence access, and accept each invite. They are named Maya, Tom and Alex (first names only).
2. Create the goal "99.9% reliable webhook delivery by Q1" in Atlassian Goals, owned by Tom, and copy its URL.
3. Fill in the `SEED_*` lines in `.env`.

### 3. Seed data

1. Write `scripts/seed/data.ts`: people (by key: `you`, `maya`, `tom`, `alex`), the 6 pages, about 15 tickets (summary, type, status, assignee, reporter, due date, parent, description, comments with author, links, page links), with WHD-1 to WHD-3 marked by their existing keys.
2. Write the story so each demo fact has a source: the goal on the goal page; the design and the retry decision on their pages and in WHD-1's comments; the two-week block in WHD-1's comments and its link to WHD-3; the payments API v3 risk on its page, in a linked ticket and in WHD-1's latest comments.

### 4. Data test

1. `scripts/seed/data.test.ts` checks:
   - 13 to 17 tickets, exactly 1 epic, 6 pages;
   - every parent, link and page reference points to something in the data;
   - every author, assignee and reporter is a known person;
   - all four people appear;
   - WHD-1 has at least 15 comments;
   - summaries and page titles are unique;
   - the "Why do we retry only 3 times?" answer (the number 3 and the schedule) is on the decision page.

### 5. Engine

1. `scripts/seed/atlassian.ts`: a small authenticated client for Jira and Confluence, built from `.env`, with one client per person whose token is set.
2. `scripts/seed/index.ts`, in order:
   1. Check settings and look up the teammates; stop if any is missing.
   2. Ensure the QENG space and its 6 pages.
   3. Ensure the tickets: create or update fields, then the parent, then the status.
   4. Ensure the issue links.
   5. Ensure the remote links to pages.
   6. Ensure the comments, adding missing ones and removing extra ones.
   7. Remove the personal-space test page and its link.
   8. Print the counts.
3. Delete `scripts/create-test-data.ts`. Update `.env.example`.

### 6. Run and check

1. `npm run typecheck`, `npm test`.
2. `npm run seed`, then `npm run seed` again.
3. Run the manual checks below.

### 7. Housekeeping

1. README: a "Demo data" section (manual setup, `npm run seed`).
2. Tick the roadmap item in `specs/roadmap.md`.

## Validation

This feature can be merged into `main` once every item below is true.

### Automated checks (each must exit 0)

- [x] `npm run typecheck` (now including `scripts/`)
- [x] `npm test`
- [x] `npm run lint`
- [x] `npm run seed`

### Sanity checks

- [x] Point one ticket's link at a summary that doesn't exist in `data.ts`, confirm `npm test` fails, then revert.
- [x] Remove `SEED_TOM_EMAIL` from `.env`, confirm `npm run seed` stops with a message naming Tom and changes nothing, then restore it.
- [x] A second `npm run seed` right after the first reports 0 created, 0 updated, 0 removed.

### Manual checks

On `ticketstory-demo.atlassian.net`:

- [x] WHD has 13 to 17 tickets, with To Do, In Progress and Done all used.
- [x] Maya, Tom, Alex and you each appear as an assignee or reporter on at least one ticket.
- [x] QENG exists with the 6 pages, and the Goal page links to the Atlassian Goal.
- [x] The epic WHD-2 links the Goal page.
- [x] The Ticket Story panel on WHD-1 shows: parent WHD-2, "is blocked by WHD-3", the payments API v3 ticket as related, the decision and design pages, and about 20 comments with the newest 5 about the API risk.
- [x] The decision page answers "Why do we retry only 3 times?"
- [x] The test page in your personal space is gone, and WHD-1 no longer links it.
- [x] No real employer, customer or personal data appears in any ticket or page.

### Code review checklist

- [x] No tokens or emails are committed: `.env` is ignored, and `.env.example` has placeholders only.
- [x] `scripts/seed/data.ts` makes no API calls.
- [x] The script only changes the WHD project, the QENG space, and the one personal-space test page.
- [x] Nothing under `src/` or in `manifest.yml` changed, apart from importing `src/jira/adf.ts`.
- [x] Nothing out of scope was added.
