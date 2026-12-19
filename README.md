# Ticket Story

> Every ticket has a story. Ticket Story tells it, answers your questions, and gets new people up to speed without booking a meeting with the expert.

Ticket Story is an [Atlassian Forge](https://developer.atlassian.com/platform/forge/) app that lives in a Jira ticket. It pulls together the ticket, its links and comments, linked Confluence pages, and the people and goals around it through the Teamwork Graph. Then it:

- **Tells the ticket's story:** why it exists, which goal it supports, what was decided, what blocked it, and who worked on it.
- **Shows real progress:** on track or at risk, with reasons, blockers and who to ask.
- **Answers questions:** "Ask this ticket" answers questions such as "Why was it done this way?", with a link to the source of every answer.
- **Gets newcomers up to speed:** "Read this first" lists the pages to read before the ticket makes sense.

All data stays inside Atlassian: the app runs on Forge with no outside servers.

Built for [Codegeist 2026](https://codegeist2026.devpost.com/), category **Apps for Software Teams**.

## Status

In development. See [`specs/roadmap.md`](specs/roadmap.md).

## Project docs

- [`specs/mission.md`](specs/mission.md): the problem, the solution, who it's for
- [`specs/tech-stack.md`](specs/tech-stack.md): the stack, risks and fallbacks
- [`specs/roadmap.md`](specs/roadmap.md): the four-day plan

## Development

You need:

- Node.js 22.23.4+, 24.22.1+ or 26.12.1+
- The Forge CLI: `npm i -g @forge/cli`
- An [Atlassian developer site](https://go.atlassian.com/cloud-dev) with Jira and Confluence

```bash
forge login     # once, with an Atlassian API token
npm install
forge deploy
forge install   # choose your dev site and Jira
forge tunnel    # optional: run functions locally while developing
```

Checks:

```bash
npm run typecheck   # TypeScript
npm test            # unit tests (Vitest)
npm run lint        # forge lint
```

Then open any Jira ticket on the site and find the **Ticket Story** panel.

## Demo data

The demo uses a fictional company, Quillfern: the Jira project **Webhook Delivery** (`WHD`) and the Confluence space **Quillfern Engineering** (`QENG`). `npm run seed` creates or updates it from `scripts/seed/data.ts`, and is safe to rerun.

Before the first run:

1. Invite three teammate accounts to the site (Maya, Tom and Alex; Gmail `+` aliases work) with Jira and Confluence access, and accept each invite.
2. Create the goal "99.9% reliable webhook delivery by Q1" in Atlassian Goals.
3. Copy `.env.example` to `.env` and fill it in. Optional teammate tokens make their comments appear as them.

```bash
npm run seed
```

## The story

On any ticket, the Ticket Story panel's **Tell the story** button writes a short story of the ticket in five sections: Why it exists, Goal, Decisions, Blockers and risks, and People.

- **What it reads, as you:**
  - the ticket (with its description and due date) and its parent's description;
  - up to 50 comments;
  - linked and child tickets (children come from Teamwork Graph);
  - the text of linked Confluence pages.
- **Progress:** above the story, a verdict (On track, At risk, Blocked or Done) with sourced reasons, the open blockers and who to ask. The app works out the dates itself: today's date, days left, how early or late a resolved ticket finished, and which blockers are still open. The model judges from those figures and cites them. A resolved ticket always shows Done.
- **Every sentence links to its source:** a ticket, a comment or a page. Sentences without a valid source are left out.
- **Model:** `claude-sonnet-5-5` through Forge LLMs, which takes about 2 to 6 seconds. Each press is billed, at roughly 5 cents.
- **Setup:** the app must be installed in **both Jira and Confluence** on the site, so it can read pages. On a ticket where the panel isn't shown yet, add it with the apps button (⊞) next to the ticket title.

## Installing for judges

The installation link and test instructions will be added here before submission.
