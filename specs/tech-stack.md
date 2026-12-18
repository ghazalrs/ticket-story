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
| Long tasks | **Forge async events** (`@forge/events`, consumer function) | Story generation can outlast the UI resolver time limit |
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

| Risk | Fallback |
|---|---|
| **Teamwork Graph API is in preview.** Calls run only as the current user, and it should only be installed on test sites. | Follow links with the plain Jira and Confluence APIs, but keep at least one real Teamwork Graph query so the bonus prize still applies. |
| **Rovo may not be available on a free developer site.** | Build "Ask this ticket" as a chat box in our own panel, using Forge LLMs. Keep the `rovo:agent` module in the manifest for the bonus prize. |
| **Forge LLMs cost money.** Codegeist gives no credits, and they are not on by default. | Check pricing and enablement on Day 1. Cache every generated story. Keep a template-based story as a backup. |
| **UI resolver time limit.** Generating a story from many comments and pages can be slow. | Generate in an async event consumer, save the result to storage, and show a "generating" state in the panel. |
| **Demo data.** We need a realistic project. | A seed script creates an entirely fictional project through the REST APIs. No employer content. |
