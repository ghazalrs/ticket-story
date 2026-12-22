# Ticket Story

> Every ticket has a story. Ticket Story tells it, answers your questions, and gets new people up to speed without booking a meeting with the expert.

Ticket Story is an [Atlassian Forge](https://developer.atlassian.com/platform/forge/) app that lives in a Jira ticket. It pulls together the ticket, its links and comments, linked Confluence pages, and, through the Teamwork Graph, its child work items and the Atlassian goals it and its epic contribute to. Then it:

- **Tells the ticket's story:** why it exists, which goal it supports, and what was decided.
- **Shows real progress:** On track, At risk, Blocked or Done, with sourced reasons, open blockers and who to ask.
- **Answers questions:** "Ask this ticket" answers questions such as "Why was it done this way?", with a link to the source of every answer.

All data stays inside Atlassian: the app runs on Forge with no outside servers.

**Demo video:** [watch on YouTube](https://youtu.be/YBZ_IZHe7VI) (3.5 minutes).

Built for [Codegeist 2026](https://codegeist2026.devpost.com/), category **Apps for Software Teams**, entered for the **Best apps with Teamwork Graph integration** bonus.


## Development

You need:

- Node.js 22.23.4+, 24.22.1+ or 26.12.1+
- The Forge CLI: `npm i -g @forge/cli`
- An [Atlassian developer site](https://go.atlassian.com/cloud-dev) with Jira and Confluence

```bash
forge login     # once, with an Atlassian API token
npm install
forge deploy --non-interactive -e development
forge install --non-interactive --site <your-site>.atlassian.net --product jira --environment development
forge install --non-interactive --site <your-site>.atlassian.net --product confluence --environment development
forge tunnel    # optional: run functions locally while developing
```

Checks:

```bash
npm run typecheck   # TypeScript
npm test            # unit tests (Vitest)
npm run lint        # forge lint
```

The app is installed in both Jira and Confluence so it can read linked pages. Then open any Jira ticket on the site and find the **Ticket Story** panel. On a ticket where the panel isn't shown yet, add it with the apps button (⊞) next to the ticket title.

**Ticket Story checks** (Jira settings → Apps) is an admin page that runs each platform check as you: it shows what the Teamwork Graph returns for a ticket (goals, with their name, link and description, and related work items) and sends one short test request to Forge LLMs.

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
  - linked tickets, subtasks and child work items (children come from the Teamwork Graph);
  - the Atlassian goals the ticket or its parent contributes to, with their descriptions (from the Teamwork Graph). A goal only appears once the work is linked to it in Atlassian Goals;
  - the text of linked Confluence pages.
- **The verdict:** the app works out the dates itself: today's date, days left, how early or late a resolved ticket finished, and which blockers are still open. The model chooses the verdict from those figures and cites them. A resolved ticket always shows Done.
- **Every sentence links to its sources:** a ticket, a comment, a page or a goal, at most two, the most direct first, shown as small chips with an icon. Tickets, pages and goals open in the same tab (Back returns to the ticket); a cited comment opens in a window inside the panel. Links to the ticket you're on are hidden. Sentences without a valid source are left out, and so are "who to ask" people whose name isn't in a source they cite.
- **Model:** `claude-sonnet-5-5` through Forge LLMs. Writing a story takes about 2 to 6 seconds and costs roughly 5 cents.
- **Saved and shared:**
  - One story per ticket is kept in Forge's Key-Value Store for 30 days and shared by everyone who opens the ticket.
  - It's written the first time the panel opens, and rewritten automatically when the ticket changes (edits, comments, transitions) or on a new day (UTC), so "days left" stays right.
  - **Rewrite** forces a new one.
- **Permission check:** before showing a saved story, the app checks, as the viewer, that they can open every ticket, comment, page and goal it cites (for a goal, the graph must still return it for that viewer). Someone who can't gets a story written from their own access, and it isn't saved. An out-of-date story is always replaced, because Jira can't tell a deleted comment or page from a hidden one: otherwise one deleted source would stop the story from ever being saved again. `forge logs` shows one line per request with the decision, never the story text.

## Permissions

The app asks for these scopes, and calls every product API as the person using it:

| Scope | Why |
| --- | --- |
| `read:jira-work` | The ticket, its comments, links and remote links |
| `read:page:confluence` | The text of linked Confluence pages |
| `read:graph:issue:jira` | Teamwork Graph: the ticket's child work items and goals |
| `read:graph:goal:atlassian` | Teamwork Graph: the goals themselves |
| `storage:app` | The shared story cache in Forge's Key-Value Store |

Stories and answers are written with Forge LLMs (`llm` module), so no data leaves Atlassian.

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

Ticket Story installs on your own test site with an installation link. It needs no outside accounts or keys: stories are written with Forge LLMs, billed to the app's developer.

### 1. Install

1. Open the **[installation link](https://developer.atlassian.com/console/install/cdca2ec4-614d-4305-83f2-ae882cad4eae?signature=AYABeIIZqYelPCuyhg3Pc4XT68wAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBLGVfiKe%2BFPl5pYgD2An%2BnQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDAdp%2BNc0tlDPRHKV3QIBEIA76PBCNdaUFfTfahwcaifK4%2BY7ZtNBcjQvYxZfKvPHvRZuH%2FW799mv6lH5exzrjER37yDuOnZIa6adPHoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTLf5IPpngHz64%2BCDsVVBiAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMe%2BArTHs4nXp7pW4AAgEQgDu94RUbD9MD%2FWm3rht%2Fq969eDa24rhp2MsatQ7%2F5Bh5zZ44pSWE%2F7JxmbTVaCfjcys4K1%2Fo3%2BZlIZWySgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAfxySNZQB7e0ouTspIQWZJ8AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy%2FaesQO6qAMyMx39ACARCAOyTRKCKJ5g858NwSd%2BuK60rxcYq0u%2BdQwqAfiXgDGe4FT8foFZkYhq3tyWFplEYULsrosc7yiieVG2XjAgAAAAAMAAAQAAAAAAAAAAAAAAAAAO1n5pfMy%2FIn%2B9tkcRNyRNv%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJb%2FfJjLnS6Z8Dx%2BRyb%2FdMjaBN7vnhSXy2gHDaK7UrMYeZegdCyPlCjtjNfRXshRUGCu7fZm39ZoTz3oWXcHe%2B4aG8%3D&product=jira&product=confluence)**.
2. Choose your site and accept the permissions (see [Permissions](#permissions)). The link installs the app in both **Jira** and **Confluence**: Confluence lets it read linked pages. If a page can't be read, the story still works and says so.
3. You need to be an admin of the site to install apps.

### 2. Try it on a ticket

Pick a ticket with some history: a due date, a few comments, a linked ticket or a linked Confluence page, and ideally a parent epic.

1. Open the ticket. The **Ticket Story** panel is under the description. If it isn't shown, add it with the apps button (⊞) next to the ticket title.
2. The first time, the story takes about 2 to 6 seconds to write. After that it's saved and opens straight away.
3. Things to try:
   - **The verdict card:** On track, At risk, Blocked or Done, the dates worked out by the app, and the main reason.
   - **Progress:** open blockers, and who to ask about what.
   - **Story:** why the ticket exists, its goal and the decisions. Click a chip to open its source: tickets, pages and goals open in the same tab, and comments open in a window inside the panel.
   - **Ask:** type a question such as "Why was it done this way?" and click **Ask**. The answer lists its sources. A question the ticket can't answer gets "Couldn't find the answer to your question in this ticket."
   - **Rewrite:** writes a new story from the ticket as it is now.

### 3. See goals from the Teamwork Graph

The Goal section cites an Atlassian goal when the ticket or its epic is linked to one:

1. In **Atlassian Goals**, open a goal (or create one) and go to its **Jira** tab. If Goals asks you to request access, give your account a Goals role in **admin.atlassian.com → Directory → Users → your user → Apps**.
2. Click **Add Jira work item** and paste the URL of the ticket or its epic. This needs the free **Atlassian Home for Jira Cloud** app: if Goals says it "has been disabled", install it from the Atlassian Marketplace.
3. Back on the ticket, click **Rewrite**. The Goal section now names the goal, with a goal chip that opens it.

To see exactly what the graph returns, open **Jira settings → Apps → Ticket Story checks**, type the ticket key and click **Run Teamwork Graph check**. It lists the ticket's goals (name, link and description) and related work items.

### 4. Optional: the demo project

To try the same project as the demo video (`WHD-1`, "Retry failed webhook deliveries"), clone this repository and follow [Demo data](#demo-data). It needs an Atlassian API token for your site.

**Rovo:** on a site with Rovo chat, pick the **Ticket Story** agent and ask about a ticket, for example "What is WHD-1 about, and why do we retry only 3 times?"
