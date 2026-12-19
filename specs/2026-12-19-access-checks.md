# Spec: Platform access checks

Branch: `phase-1-access-checks`
Roadmap item: Access checked: Teamwork Graph API, Rovo on the dev site, Forge LLMs (enablement and cost)

## Requirements

### Context

- Phase 2 (story and progress judgment) and Phase 3 ("Ask this ticket") depend on three platform features, each with a fallback in `specs/tech-stack.md`. Before building on them, we need to know which ones work on `ticketstory-demo.atlassian.net` and what they cost.
- The app today: a UI Kit `jira:issuePanel` with one resolver, `getTicketData`, that returns `TicketData` (`src/types.ts`) built by `fetchTicket` (`src/jira/client.ts`) and `mapTicket` (`src/jira/map.ts`). Scope: `read:jira-work`. The seed script has filled WHD and QENG with demo data.
- What the docs say (read Dec 19, 2026):
  - **Teamwork Graph API** is in Preview. A Forge app calls it with `api.asUser().requestTeamworkGraph(...)` (`@forge/api`) and needs a `read:graph:*` scope for every object type a query reads, which the admin grants on install. Missing scopes don't error: the results just leave that data out. New apps must use curated or persisted queries, not raw Cypher. Source: https://developer.atlassian.com/platform/forge/call-the-teamwork-graph-api/
  - **Rovo**: an app adds a `rovo:agent` module (`key`, `name` up to 30 characters, `prompt`) and `action` modules (`key`, `name`, `function`, `actionVerb`, `description`, `inputs`). Rovo usage is billed to the customer's organization from Rovo credits included in paid Jira and Confluence plans. The docs don't say what happens on a site without Rovo. Sources: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ and https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/
  - **Forge LLMs** (`@forge/llm`) run Claude models (Haiku, Sonnet, Opus). There is no free allowance: usage is billed to the Developer Space, capped at $1.00 per hour for apps that aren't paid Marketplace apps (over the cap, calls fail with `429 FORGE_LLMS_USAGE_QUOTA_EXCEEDED`). Adding Forge LLMs is a major version upgrade. Sources: https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api/ and https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/
- Bonus prizes this feeds: Best apps with Teamwork Graph integration, Best Agents (Rovo).

### In scope

- **Three probes kept in the app**, each a small backend function that later phases build on:
  1. **Teamwork Graph:** `checkTeamworkGraph` runs one curated or persisted query, as the user, that returns objects related to a Jira ticket (for example its linked Confluence pages, people or goal). It returns what came back, or the error.
  2. **Forge LLMs:** `checkLlm` sends one short prompt ("Reply with the single word OK") to the cheapest active Haiku model and returns the reply, the model used and the token counts.
  3. **Rovo:** a minimal `rovo:agent` named "Ticket Story" with one `action`, `get-ticket-data` (`actionVerb: GET`, input `issueKey`), that returns the same `TicketData` the panel uses, fetched as the user.
- **A checks page:** a `jira:adminPage` titled "Ticket Story checks" (visible to Jira admins only), with one button per probe, a ticket key field (default `WHD-1`) for the Teamwork Graph probe, and each probe's result or error shown as text.
- **Manifest changes:** the agent and action modules, the admin page, Forge LLMs enablement, and the `read:graph:*` scopes the chosen query needs. Then deploy with `--approve` and upgrade the dev install.
- **A findings doc**, `specs/platform-access.md`: for each of the three, whether it works on the demo site, what it needed (scopes, modules, approvals), what a call costs or returns, and the decision for Phase 2 and 3 (use it, or which fallback). The result of each probe run is pasted in.
- **Tech stack update:** `specs/tech-stack.md`'s "Known risks and fallbacks" table updated to match the findings.
- Unit tests for any pure functions the probes add (for example turning a Teamwork Graph response into a list).

### Out of scope

- Using any of the three in the panel. The story (Phase 2) and "Ask this ticket" (Phase 3) come later.
- A Rovo agent prompt tuned for real questions, and more than one action (Phase 3).
- Choosing the model for the story, prompt design, and caching (Phase 2).
- An MCP server (stretch goal).
- Changing what `getTicketData` returns, including adding an epic's children (noted for Phase 2 in the roadmap).

### Decisions

| Decision | Choice | Reason |
| -------- | ------ | ------ |
| Probe code | Kept, behind its own backend functions | Phase 2 and 3 build on the same calls |
| Where probes run | A `jira:adminPage`, "Ticket Story checks" | Keeps test buttons out of the panel users see; only admins see it |
| LLM model | The cheapest active Haiku model listed for Forge LLMs at build time (today `claude-haiku-5-5`) | A one-word test call costs a tiny fraction of a cent |
| LLM spend | One call per button press; the page says each press is billed | No free allowance; avoid accidental repeats |
| Teamwork Graph query | A curated or persisted query (raw Cypher isn't allowed for new apps), chosen from the curated queries docs at build time | Must work for a new app |
| Teamwork Graph scopes | Only the `read:graph:*` scopes the chosen query reads | Least privilege; missing scopes silently empty the results, so each one is checked |
| Rovo action data | Reuses `fetchTicket` and `mapTicket`, as the user | One data path for panel and agent; Jira permissions still apply |
| Action input | `issueKey`, validated against `^[A-Z][A-Z0-9_]+-\d+$` before any call | The agent passes text from chat |
| Findings location | `specs/platform-access.md`, linked from `specs/tech-stack.md` | Next to the other planning docs |
| If a probe fails | Record the exact error and the fallback; the probe code stays if it may work later (for example once Rovo is enabled) | A clear "no" is a valid result for this item |

## Plan

### 1. Prepare

1. Confirm the current branch is `phase-1-access-checks` and the working tree is clean.
2. Read the current docs for:
   - the Forge LLMs SDK reference (manifest entry, `chat` call, response shape),
   - the Teamwork Graph curated queries and scopes pages,
   - `jira:adminPage`,
   - how Rovo action functions receive inputs and whether they can call `asUser()`.
3. Install `@forge/llm`.

### 2. Teamwork Graph probe

1. Pick a curated or persisted query that starts from a Jira issue and returns related objects. Note the scopes it reads.
2. Write `src/probes/teamwork-graph.ts`, which runs the query with `api.asUser().requestTeamworkGraph` for an issue key, and a pure function that summarizes the response (object types, titles, counts).
3. Unit-test the summary function with a saved sample response.

### 3. Forge LLMs probe

1. Write `src/probes/llm.ts` with `checkLlm`: one chat call, returning the reply text, the model and the token usage.
2. Add the Forge LLMs manifest entry.

### 4. Rovo agent

1. Add `rovo:agent` "Ticket Story" with a short prompt: answer questions about a Jira ticket using `get-ticket-data`, and always say which ticket, comment or page an answer comes from.
2. Add the `get-ticket-data` action and its function in `src/rovo/get-ticket-data.ts`, reusing `fetchTicket` and `mapTicket`. Validate `issueKey`; return a clear error for a bad key or a missing ticket.
3. Unit-test the key validation.

### 5. Checks page

1. Add the `jira:adminPage` module and `src/frontend/checks/index.tsx`: three sections with a button each, the ticket key field, and the result as text. The LLM button says each press is billed.
2. Add resolvers `checkTeamworkGraph` and `checkLlm`.

### 6. Deploy and run

1. `npm run typecheck`, `npm test`, `npm run lint`.
2. `forge deploy --non-interactive -e development --approve MAJOR_VERSION_RULE`, then `forge install --non-interactive --upgrade --site ticketstory-demo.atlassian.net --product jira -e development`.
3. Open the checks page (Jira settings → Apps → Ticket Story checks) and run each probe once.
4. Open Rovo chat on the site, choose the Ticket Story agent, and ask: "What is WHD-1 about, and why do we retry only 3 times?"

### 7. Findings and housekeeping

1. Write `specs/platform-access.md` with each probe's result, what it needed, its cost, and the decision for Phase 2 and 3.
2. Update the risks table in `specs/tech-stack.md` and link the findings doc.
3. Tick the roadmap item in `specs/roadmap.md`.

## Validation

This feature can be merged into `main` once every item below is true.

### Automated checks (each must exit 0)

- [x] `npm run typecheck`
- [x] `npm test`
- [x] `npm run lint`
- [x] `forge deploy --non-interactive -e development --approve MAJOR_VERSION_RULE`

### Sanity checks

- [x] Run the `get-ticket-data` action function with `issueKey: "not a key"` (via a unit test) and confirm it returns the validation error without calling Jira.
- [x] Run the Teamwork Graph probe on a key that doesn't exist (for example `WHD-9999`) and confirm the page shows an empty or error result instead of crashing.

### Manual checks

On `ticketstory-demo.atlassian.net`:

- [x] The "Ticket Story checks" admin page opens and shows the three sections.
- [x] The Teamwork Graph probe on WHD-1 shows its result (related objects, or an error), and the result is pasted into the findings doc.
- [x] The Forge LLMs probe shows a reply, the model and token counts, or an error, and the result is pasted into the findings doc.
- [x] Rovo chat either lists the Ticket Story agent and answers the WHD-1 question using the action, or the findings doc records exactly why it couldn't (for example, no Rovo on the site).
- [x] The panel on WHD-1 still shows the same data as before.

### Code review checklist

- [x] `specs/platform-access.md` answers, for each of the three: works or not, what it needs, cost, decision.
- [x] Every Jira and Teamwork Graph call uses `asUser()`.
- [x] The manifest adds only the scopes the probes use.
- [x] The action validates `issueKey` before calling Jira.
- [x] Nothing in the panel changed.
- [x] Nothing out of scope was added. (One addition inside the probe: a schema lookup, added after the docs' `title` field turned out not to exist. It answers which fields Phase 2 can use.)
