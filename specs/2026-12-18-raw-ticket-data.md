# Spec: Raw ticket data in the issue panel

Branch: `phase-1-raw-ticket-data`
Roadmap item: Forge app scaffolded and installed on a dev site; the Jira issue panel shows the ticket's raw links, comments and linked pages

## Requirements

### Context

- The app is scaffolded (UI Kit, TypeScript), deployed to the development environment and installed in Jira on `ticketstory-demo.atlassian.net`. The panel on WHD-1 shows the template's "Hello, world!" from the `getText` resolver.
- Code today: `src/frontend/issue-panel/index.tsx` (panel), `src/resolvers/index.ts` (resolver), `src/index.ts` (handler export), `manifest.yml` (no scopes yet).
- This is the data layer for everything after it. Phase 2's story, progress judgment and caching, and Phase 3's "Ask this ticket" and "Read this first", all start from the object this feature builds. So the data is fetched in the backend, where Phase 2's background job can reuse it.
- Conventions from `AGENTS.md` and `specs/tech-stack.md`: UI Kit components only (from `@forge/react`), `asUser()` for product API calls, least-privilege scopes, `forge lint` after every manifest change, redeploy and reinstall after adding scopes.
- Mission principle "every claim has a source": every item the panel lists links to where it came from.
- Only WHD-1 exists so far, with no links or comments. The seed script (next roadmap item) creates the full demo project; until then, manual checks use a couple of tickets made by hand.

### In scope

- A backend resolver, `getTicketData`, that returns one `TicketData` object for the ticket the panel is open on:
  - **Ticket:** key, summary, type, status, assignee, reporter, created and updated dates.
  - **Parent:** the parent ticket (for example the epic), if any: key, summary, type, status.
  - **Linked tickets:** every Jira issue link, with the relationship as Jira words it from this ticket's side (for example "is blocked by", "blocks", "relates to"), and the other ticket's key, summary and status.
  - **Subtasks:** key, summary, status.
  - **Comments:** the total count, and the latest 5 (newest first), each with author, created date and a plain-text version of the body.
  - **Confluence pages:** the ticket's remote links that point to Confluence, each with title and URL.
- The resolver reads the ticket key from the Forge invocation context, not from the frontend payload.
- Pure mapping functions that turn the Jira API responses into `TicketData`, including an ADF-to-plain-text function for comment bodies. These are unit-tested.
- The panel shows the data in sections: Parent, Linked tickets, Subtasks, Confluence pages, Comments. Each ticket and page is a link that opens it. Empty sections show a short "None" line instead of disappearing.
- Loading state (spinner) while the data is fetched, and an error state (`SectionMessage`) if the fetch fails, with the error message.
- Remove the duplicate "Ticket Story" text and the `getText` resolver.
- The `read:jira-work` scope in `manifest.yml`, then redeploy and reinstall (upgrade) on the dev site.
- Vitest, with an `npm test` script.

### Out of scope

- AI story, progress judgment and caching in Forge storage (Phase 2).
- Reading Confluence page contents, the Confluence API, and installing the app in Confluence (Phase 2, when the story needs page text).
- Teamwork Graph queries (Phase 1 access checks, then Phase 2).
- Remote links that aren't Confluence pages (for example web links, Bitbucket). They are left out of `TicketData` for now.
- Comments beyond the latest 5, comment formatting, and comment replies.
- Change history, worklogs, attachments and custom fields.
- The seed script and the demo data (next roadmap item).
- Polished design: this phase uses plain UI Kit layout. UI polish is Phase 3.

### Decisions

| Decision | Choice | Reason |
| -------- | ------ | ------ |
| Where data is fetched | Backend resolver, `api.asUser().requestJira` from `@forge/api` | Phase 2's background job and cache reuse it; `asUser` keeps Jira's own permission checks |
| Which ticket | `req.context.extension.issue.key` in the resolver | The frontend payload can't point the resolver at another ticket |
| Confluence pages | Title and URL from Jira remote links where `application.type` is `com.atlassian.confluence` | No Confluence scope or Confluence install needed yet |
| Comments | Latest 5, newest first, plain text, plus total count | Keeps the panel short; Phase 2 summarizes all of them |
| Comment text | Our own ADF-to-plain-text function (walks `text` nodes, line breaks between blocks, mentions as `@Name`) | No extra dependency; easy to unit-test |
| Scopes | `read:jira-work` only | Covers issue, comment and remote link reads; least privilege |
| Ticket URLs | `<siteUrl>/browse/<KEY>`, with `siteUrl` from the panel's product context | Absolute links work from inside the panel |
| API calls | Three requests in parallel: issue (with `fields=summary,status,issuetype,assignee,reporter,created,updated,parent,issuelinks,subtasks`), comments (`orderBy=-created&maxResults=5`), remote links | One round trip's worth of latency, and only the fields we need |
| Code layout | `src/jira/client.ts` (API calls), `src/jira/map.ts` (mapping), `src/jira/adf.ts` (ADF to text), `src/types.ts` (`TicketData`), tests next to them as `*.test.ts` | Mapping stays pure and testable, apart from the API calls |
| Tests | Vitest unit tests on mapping and ADF functions, using sample API responses saved under `src/jira/__fixtures__/` | Checks the data shape without a live site |
| Failed sub-request | If comments or remote links fail, the rest still shows, and that section says "Couldn't load"; if the issue request fails, the whole panel shows the error | One bad call shouldn't blank the panel |

## Plan

### 1. Prepare

1. Confirm the current branch is `phase-1-raw-ticket-data` and the working tree is clean.
2. Check the current Forge docs for `jira:issuePanel` resolver context, `@forge/api` `asUser().requestJira`, and the scopes for the three Jira endpoints.
3. Run `npm i @forge/api` and `npm i -D vitest`. Add `"test": "vitest run"` to `package.json`.

### 2. Types and pure functions

1. Write `TicketData` and its parts in `src/types.ts`.
2. Save sample responses in `src/jira/__fixtures__/`: an issue with a parent, two issue links (one inward, one outward), a subtask; a comment page with ADF bodies (paragraphs, a mention, a list); a remote link list with one Confluence link and one web link.
3. Write `adfToText` in `src/jira/adf.ts`.
4. Write `mapTicket(issue, comments, remoteLinks)` in `src/jira/map.ts`.

### 3. Unit tests

1. `adf.test.ts`: paragraphs, mentions, lists, empty or missing body.
2. `map.test.ts`: link direction wording, parent present and absent, comment order and count, only Confluence remote links kept, missing assignee.

### 4. Backend

1. Write `src/jira/client.ts` with the three `asUser().requestJira` calls, run in parallel. Comments and remote links failing are reported, not thrown.
2. Replace `getText` in `src/resolvers/index.ts` with `getTicketData`, which reads the issue key from `req.context`, calls the client, and returns `mapTicket(...)`. The resolver context has no site URL, so the panel builds ticket links from `useProductContext().siteUrl`.
3. Add `permissions.scopes: [read:jira-work]` to `manifest.yml`. Run `forge lint`.

### 5. Panel

1. Rewrite `src/frontend/issue-panel/index.tsx`: call `getTicketData`, show a spinner while loading, a `SectionMessage` on error, then the five sections with `Heading`, `Stack`, `Link`, `Lozenge` (status) and `Text`.
2. Remove the duplicate "Ticket Story" text.

### 6. Deploy and check

1. `npm run typecheck`, `npm test`, `npm run lint`.
2. `forge deploy --non-interactive -e development --approve MAJOR_VERSION_RULE` (adding a scope is a major version), then `forge install --non-interactive --upgrade --site ticketstory-demo.atlassian.net --product jira -e development` (the scope changed).
3. Make test data by hand: WHD-2 linked to WHD-1 as "is blocked by", WHD-1 under an epic, 6 comments on WHD-1, and a Confluence page linked from WHD-1.
4. Run the manual checks below.

### 7. Housekeeping

1. Update `README.md` (Development: `npm test`) and `specs/tech-stack.md` if anything changed.
2. Tick the roadmap item in `specs/roadmap.md`.

## Validation

This feature can be merged into `main` once every item below is true.

### Automated checks (each must exit 0)

- [x] `npm run typecheck`
- [x] `npm test`
- [x] `npm run lint`
- [x] `forge deploy --non-interactive -e development`

### Sanity checks

- [x] Change the expected link wording in one `map.test.ts` case, confirm `npm test` fails, then revert.
- [x] Temporarily throw inside the remote links call, deploy, and confirm the panel still shows the other sections with "Couldn't load" under Confluence pages; then revert.

### Manual checks

On `ticketstory-demo.atlassian.net`, in the WHD project:

- [x] WHD-1 shows its key, summary, type, status, assignee (or "Unassigned"), reporter and dates.
- [x] WHD-1 shows its epic under Parent, with a link that opens the epic.
- [x] WHD-1 lists WHD-2 under Linked tickets as "is blocked by WHD-2", and WHD-2 lists WHD-1 as "blocks WHD-1".
- [x] With 6 comments on WHD-1, the panel says 6 comments and shows the newest 5, newest first, as readable text with author and date.
- [x] The linked Confluence page appears under Confluence pages with its title, and the link opens it.
- [x] A ticket with no parent, links, subtasks, comments or pages shows "None" in each section and no errors.
- [x] The panel shows a spinner before the data appears.
- [x] "Ticket Story" appears only once (the panel title).

### Code review checklist

- [x] The resolver gets the ticket key from `req.context`, never from the payload.
- [x] Every Jira call uses `asUser()`.
- [x] `manifest.yml` has only the `read:jira-work` scope.
- [x] The frontend imports components only from `@forge/react`.
- [x] Mapping and ADF functions have no Forge imports and are covered by tests.
- [x] No secrets, tokens or site-specific values are committed (`siteUrl` comes from context).
- [x] Nothing out of scope was added.
