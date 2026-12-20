# Roadmap

Deadline: **Tue Dec 22, 2026, 3:00 PM EST.** 

Each phase is specced with `/feature-spec` before it is built. See `mission.md` for the goals and `tech-stack.md` for the stack.

## Phase 1: Setup and data

- [x] Forge app scaffolded and installed on a dev site; the Jira issue panel shows the ticket's raw links, comments and linked pages
- [x] Seed script creates a fictional demo project: about 15 tickets, about 6 Confluence pages, 4 people, 1 goal
- [x] Access checked: Teamwork Graph API, Rovo on the dev site, Forge LLMs (enablement and cost)

## Phase 2: The story

- [x] Panel shows the AI-written story, with a source link for every claim
- [x] Progress judgment: on track or at risk, with reasons, blockers and who to ask
- [x] Stories generated in the background and cached in Forge storage, with a refresh button
  - Note: "background" means the panel writes the story itself on open, as the user. Async events would read as the app.

## Phase 3: Questions and newcomers 

- [x] "Ask this ticket": a Rovo agent answers questions with source links (fallback: chat in the panel)
  - Note: the panel box is tested; the Rovo agent is built but untested because Rovo chat isn't available on the site.
- [x] ~~"Read this first": the pages and concepts to read before the ticket makes sense~~
  - Dropped on Dec 20 after a working build: the story and answers already link every page they use, so a separate reading list repeated those links.
- [x] UI polish: loading, empty and error states
  - Note: redesigned as a verdict card plus Progress, Story and Ask tabs, with source chips (`specs/2026-12-20-ui-polish.md`).
  - Note: the panel loads after the page and grows, which pushes Jira's comments down; a comment link scrolls to the right comment, then the view jumps. Fixed in the caching branch: cited comments now open in a window inside the panel instead of a new tab.

## Phase 4: Demo and submit 

- [ ] Bugs fixed; tested on tickets other than the demo ticket
- [ ] Demo video on public YouTube, under 5 minutes (aim for about 3)
- [ ] Devpost write-up, installation link and judge instructions

## Buffer 

- [ ] Submitted on Devpost by noon EST

## Stretch (only if ahead of schedule)

- [ ] Bitbucket: linked pull requests and reviewers in the story
- [ ] Expose an MCP server from the Forge app (Best app with Atlassian MCP bonus)

## Cut list (if time runs out)

Drop in this order: Bitbucket code section → "Read this first" → Rovo agent (keep the panel's own chat) → progress judgment (keep the story).

## Demo story (about 2 to 3 minutes)

1. A new engineer opens a ticket she doesn't understand: 4 links, 30 comments, no clue why it exists.
2. Ticket Story shows the story: created to support a goal, design decided in a linked doc, blocked for 2 weeks by another ticket, now at risk because of an API change.
3. She asks, "Why do we retry only 3 times?" She gets the answer with a link to the decision page.
4. Close with: no meeting needed, and the expert's time saved.
