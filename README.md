# Ticket Story

> Every ticket has a story. Ticket Story tells it, answers your questions, and gets new people up to speed without booking a meeting with the expert.

Ticket Story is an [Atlassian Forge](https://developer.atlassian.com/platform/forge/) app that lives in a Jira ticket. It pulls together the ticket, its links and comments, linked Confluence pages, and, through the Teamwork Graph, its child work items and the Atlassian goals it and its epic contribute to. Then it:

- **Tells the ticket's story:** why it exists, which goal it supports, what was decided, what blocked it, and who worked on it.
- **Shows real progress:** on track or at risk, with reasons, blockers and who to ask.
- **Answers questions:** "Ask this ticket" answers questions such as "Why was it done this way?", with a link to the source of every answer.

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
2. Create the goal "99.9% reliable webhook delivery by Q1" in Atlassian Goals. After seeding, open the goal's **Jira** tab and add the epic `WHD-2` as contributing work. This needs the free **Atlassian Home for Jira Cloud** app on the site (Goals says it "has been disabled" when it's missing), and Goals access for your account.
3. Copy `.env.example` to `.env` and fill it in. Optional teammate tokens make their comments appear as them.

```bash
npm run seed
```

## The story

On any ticket, the Ticket Story panel shows:

- **A verdict card**, always visible: On track (green), At risk (yellow), Blocked (red) or Done (grey), a date line worked out by the app (for example "Due Jan 15 · 26 days left · no open blockers", or "Finished 4 days late"), and the main reason.
- **Three tabs:**
  - **Progress:** the other reason, open blockers, and who to ask (name, what to ask them about, sources).
  - **Story:** Why it exists, Goal and Decisions, each with at most two short sentences.
  - **Ask:** the "Ask this ticket" box.

- **What it reads, as you:**
  - the ticket (with its description and due date) and its parent's description;
  - up to 50 comments;
  - linked and child tickets (children come from Teamwork Graph);
  - the Atlassian goals linked to the ticket or its parent, with their descriptions (from Teamwork Graph);
  - the text of linked Confluence pages.
- **Progress:** above the story, a verdict (On track, At risk, Blocked or Done) with sourced reasons, the open blockers and who to ask. The app works out the dates itself: today's date, days left, how early or late a resolved ticket finished, and which blockers are still open. The model judges from those figures and cites them. A resolved ticket always shows Done.
- **Every sentence links to its sources:** a ticket, a comment, a page or a goal, at most two, the most direct first, shown as small chips with an icon. Tickets, pages and goals open in the same tab (Back returns to the ticket); a cited comment opens in a window inside the panel. Links to the ticket you're on are hidden. Sentences without a valid source are left out, and so are "who to ask" people whose name isn't in a source they cite.
- **Model:** `claude-sonnet-5-5` through Forge LLMs. Writing a story takes about 2 to 6 seconds and costs roughly 5 cents.
- **Saved and shared:**
  - One story per ticket is kept in Forge's Key-Value Store for 30 days and shared by everyone who opens the ticket.
  - It's written the first time the panel opens, and rewritten automatically when the ticket changes (edits, comments, transitions) or on a new day (UTC), so "days left" stays right.
  - **Rewrite** forces a new one.
- **Permission check:** before showing a saved story, the app checks, as the viewer, that they can open every ticket, comment, page and goal it cites (for a goal, the graph must still return it for that viewer). Someone who can't gets a story written from their own access, and it isn't saved. An out-of-date story is always replaced, because Jira can't tell a deleted comment or page from a hidden one: otherwise one deleted source would stop the story from ever being saved again. `forge logs` shows one line per request with the decision, never the story text.
- **Setup:** the app must be installed in **both Jira and Confluence** on the site, so it can read pages. On a ticket where the panel isn't shown yet, add it with the apps button (⊞) next to the ticket title.

## Ask this ticket

The panel's **Ask** tab has an **Ask this ticket** box. The question and answer stay when you switch tabs.
- **How it answers:** it uses the same sources as the story, read as you, and gives up to three short sentences, then lists the sources once at the end (up to three). An answer with no valid source is not shown.
- **No answer:** if the ticket doesn't answer the question, it says "Couldn't find the answer to your question in this ticket."
- **Cost:** answers aren't saved, and each question costs about 3 to 5 cents in Forge LLMs.

**Rovo:** the **Ticket Story** agent answers the same kind of question in Rovo chat.
- It calls the `get-ticket-sources` action, which returns the same numbered sources with labels and links, and it cites every fact as a link.
- It uses Rovo's own model, so it adds no Forge LLM cost.
- It needs Rovo chat on the site; it couldn't be tested on the demo site, where Rovo chat isn't available.

## Installing for judges

The installation link and test instructions will be added here before submission.
