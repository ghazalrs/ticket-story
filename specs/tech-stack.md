# Tech stack

| Layer | Choice | Why |
|---|---|---|
| Platform | **Atlassian Forge** (required) | Hosting, auth and install are handled for us |
| Runtime | **Node.js + TypeScript** | Forge's backend runtime |
| UI | **Forge UI Kit**, `jira:issuePanel` module | Native look, fastest to build |
| Data: work items | **Jira REST API** (`api.asUser().requestJira`) | Ticket, links, comments, history, epic or goal |
| Data: docs | **Confluence REST API** (`api.asUser().requestConfluence`) | Linked design and decision pages |
| Data: connections | **Teamwork Graph API** (GraphQL) | Ties tickets, pages, people and goals together |
| AI: Q&A | **Rovo agent** (`rovo:agent` with `action` modules) | "Ask this ticket"; also targets the Rovo bonus prize |
| AI: story and progress | **Forge LLMs** (`@forge/llm`) | Summaries and progress judgment inside the panel |
| Long tasks | Not needed so far: stories are written in the UI resolver | Async event consumers have no user, so they'd read as the app. Generation takes 2 to 6s, well within the 25s resolver limit |
| Storage | **Forge storage** (key-value) | Caches generated stories |
| Code (optional) | Bitbucket REST API | Linked pull requests and reviewers |

## Design rule

**Runs on Atlassian.** Data stays inside Forge with no outside servers. This keeps the security story simple.

## Local tooling

- Node.js (Forge CLI needs `^22.23.4 || ^24.22.1 || >=26.12.1`)
- Forge CLI (`npm i -g @forge/cli`)
- An Atlassian developer site with Jira and Confluence

Common commands:

```bash
forge login              # once, with an Atlassian API token
forge deploy             # deploy to the development environment
forge install            # install on the dev site
forge tunnel             # run functions locally with hot reload
forge logs               # read function logs
```

## Known risks and fallbacks

Access check results: [platform-access.md](platform-access.md).

| Risk | Fallback |
|---|---|
| **Teamwork Graph API is in preview.** Calls run only as the current user, and a missing scope silently empties the results. | Checked Dec 19: works on the demo site (parent, children and blockers of a ticket). Use it for related work; look up ticket details with the Jira API, since the graph returns only ids. |
| **Rovo is not available on the demo site.** Rovo is on the Free plan and chat doesn't appear in Jira or Confluence, so the agent couldn't be tested. | Build "Ask this ticket" as a question box in our own panel, using Forge LLMs. Keep the `rovo:agent` module in the manifest for the bonus prize. |
| **Forge LLMs cost money.** No free allowance; capped at $1.00 per hour for apps that aren't paid Marketplace apps. | Checked Dec 19: works (`claude-haiku-5-5`). A story costs about 1¢ on Haiku and 5¢ on Sonnet. Cache every generated story. Keep a template-based story as a backup. |
| **UI resolver time limit.** Generating a story from many comments and pages can be slow. | Measured at 2 to 6 seconds, against the 25s limit. Stories are written in the resolver as the user and saved in the Key-Value Store (`specs/2026-12-19-cache.md`). If a big ticket ever gets close to the limit, cut the comment or page text before moving to async events. |
| **Demo data.** We need a realistic project. | A seed script creates an entirely fictional project through the REST APIs. No employer content. |
