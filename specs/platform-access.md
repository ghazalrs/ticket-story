# Platform access findings

What works on `ticketstory-demo.atlassian.net` for the three platform features later phases depend on. Checked Dec 19, 2026, with app version 4.x in the development environment, using the probes on the **Ticket Story checks** admin page (Jira admin settings → Marketplace apps → Apps → Ticket Story checks).

Spec: `specs/2026-12-19-access-checks.md`.

## Summary

| Feature | Works on the demo site? | Decision for Phase 2 and 3 |
| ------- | ----------------------- | -------------------------- |
| Teamwork Graph API | **Yes.** Returns a ticket's parent, children and blockers, as the user. | Use it in Phase 2 for the ticket's related work, including an epic's children. Keep one real graph query in the app for the Teamwork Graph prize. |
| Forge LLMs | **Yes.** One call to `claude-haiku-5-5` returned "OK". | Use it to write the story (Phase 2) and to answer "Ask this ticket" (Phase 3). Cache every result. |
| Rovo | **No, not testable.** Rovo exists in the organization, but Rovo chat isn't available on the site, so the agent couldn't be reached. | Keep the `rovo:agent` and its action in the manifest. Build "Ask this ticket" in the panel with Forge LLMs. |

## Teamwork Graph API

**What it needed**

- Call: `api.asUser().requestTeamworkGraph(query, variables)` from `@forge/api`. Runs as the user, so their permissions apply.
- Scopes, one per object type the query reads: `read:graph:issue:jira` and `read:graph:goal:atlassian`. Both are granted at install (`forge install --upgrade` listed them).
- Curated fields only (raw Cypher isn't available to new apps): `jiraWorkItemGoals` and `jiraWorkItemHierarchy` with `kinds: [PARENT, CHILD, BLOCKS, BLOCKED_BY]`.
- Input is the ticket's ARI, `ari:cloud:jira:<cloudId>:issue/<numeric issue id>`. The cloud id comes from the resolver's `context.cloudId`. The issue id comes from the Jira REST API.

**Results**

- First run failed with `Field 'title' in type 'JiraWorkItem' is undefined`. The docs' example field doesn't exist on this schema, and one bad field rejects the whole query. Fixed by selecting only `__typename` and `id`.
- WHD-1: HTTP 200, 4 related tickets: `issue/10001` WHD-2 (parent), `issue/10002` WHD-3 (blocker), `issue/10003` WHD-4 and `issue/10004` WHD-5 (subtasks). This matches the panel.
- WHD-2: HTTP 200, 11 related tickets, matching the epic's 11 child work items in Jira.
- Goals: 0 for both tickets. See "Open questions".
- WHD-9999: `{"ok": false, "error": "Jira returned 404 for WHD-9999"}`. The page shows the error and doesn't crash.
- The schema lookup (`__type(name: ...)`) returns `null` for both types: the API hides its schema. Field names have to come from the docs and be tested.

**Notes for Phase 2**

- The graph returns only ARIs. The last part of each ARI is the Jira issue id, so the app looks up keys, summaries and statuses with one Jira search (`id in (...)`).
- This also fixes the gap noted in the roadmap: an epic's children come from `CHILD`.
- A missing scope doesn't cause an error, just empty results. Any new object type (Confluence pages, people) needs its scope added and checked.

**Cost:** no separate charge. Normal Forge compute only.

## Forge LLMs

**What it needed**

- Package `@forge/llm` (`chat`, `list`) and a manifest module: `llm: - key: ticket-story-llm, model: [claude]`.
- Adding it was a major version change, deployed with `--approve MAJOR_VERSION_RULE`, then `forge install --upgrade`.
- No API key. The app got the "Runs on Atlassian" badge as eligible.
- `@forge/llm` needs the Forge runtime as soon as it's imported. Pure helpers live in separate files (`src/probes/pick-model.ts`) so unit tests don't import it.

**Result**

```json
{ "ok": true, "model": "claude-haiku-5-5", "reply": "OK", "inputTokens": 18, "outputTokens": 4,
  "creditsPerMillion": { "input": 5, "output": 5 } }
```

**Cost**

- Pricing: no free allowance. Credits per million tokens: Haiku 5.5 is 5 in and 5 out, Sonnet 5.5 is 20 and 20. A credit costs $0.10 for input and $0.50 for output. Apps that aren't paid Marketplace apps are capped at $1.00 of usage per hour; over the cap, calls fail with `429 FORGE_LLMS_USAGE_QUOTA_EXCEEDED`. Source: https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/
- This call: about $0.00002.
- A Phase 2 story, estimated from about 20,000 input tokens (ticket, comments, pages) and a 1,000-token answer: about $0.01 on Haiku 5.5 and about $0.05 on Sonnet 5.5. The hourly cap allows about 100 Haiku stories an hour without caching.

## Rovo

**What it needed**

- Modules: a `rovo:agent` (`ticket-story-agent`, name "Ticket Story", prompt, two conversation starters) and an `action`, `actionVerb: GET`, input `issueKey`. Both deployed without errors. The action was `get-ticket-data` (raw ticket data) until Phase 3 replaced it with `get-ticket-sources` (numbered sources with labels and links; `specs/2026-12-20-ask.md`).
- The action reuses `fetchTicket` and `mapTicket` as the user, and checks `issueKey` against `^[A-Z][A-Z0-9_]+-\d+$` before calling Jira. Unit-tested.

**What we found on the site**

- admin.atlassian.com → AI and Rovo:
  - **Access:** "Rovo features are available for all apps"; no app is blocked.
  - **Rovo settings:** beta features are on.
  - **Agents:** "No agents", and the site picker shows "No options".
- Billing and subscriptions: **Rovo** is on the **Free** plan, and **Rovo credits** are "Included Usage". Confluence is on Standard.
- Neither Jira nor Confluence shows a Rovo button or chat. `home.atlassian.com/chat` redirects to the Rovo marketing page with "Get Rovo".
- So the agent couldn't be reached. The likely cause is that the Free Rovo plan doesn't include chat and agents, but neither the module docs nor the site says so.

**Update, Dec 19:** a 14-day Teamwork Collection Standard trial (Jira, Confluence, Loom, Rovo) was started on the site to try the agent. It ends around Jan 2, 2027, then costs $15 per user per month (about $60 a month for 4 users) unless cancelled. Right after it started, the admin Agents page still listed no agents. Retest the agent once Rovo appears in Jira; if Ticket Story is missing, reinstall the app so the agent registers.

**Update, Dec 19 (Phase 3):** still no Rovo button or chat in Jira during the trial, so the agent's answers remain untested. The panel's "Ask this ticket" box is the tested path.

**Decision:** keep the agent and the action in the manifest; they cost nothing while unused. Phase 3's "Ask this ticket" is a question box in the panel using Forge LLMs. If Rovo chat becomes available on the site (for example on a paid plan or trial), the agent can be tested again without code changes.

## Open questions

- **Goals:** `jiraWorkItemGoals` returned 0 for WHD-1 and WHD-2. The goal from Atlassian Goals hasn't been linked to WHD-2 through Jira's Goals field yet; the seed script only attached the Confluence goal page. To test, link the goal to WHD-2, wait about a minute, and run the check again.
