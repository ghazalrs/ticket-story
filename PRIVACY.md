# Ticket Story privacy policy

Last updated: December 21, 2026

Ticket Story is an Atlassian Forge app for Jira. This page explains what it reads, what it stores, and where that data goes. In short: everything stays inside Atlassian, the app only reads what you can already see, and it keeps one story per ticket for up to 30 days.

## What the app reads

When you open the Ticket Story panel, ask a question, or use the Ticket Story Rovo agent, the app reads, **as you** (with your own Jira and Confluence permissions):

- the ticket: summary, description, status, type, dates, assignee and reporter names;
- up to 50 of its newest comments, with their authors' display names;
- its parent, linked tickets, subtasks and child work items;
- the text of Confluence pages linked to the ticket;
- the Atlassian goals the ticket or its parent contributes to, with their name, link and description (through the Teamwork Graph).

It can't read anything you can't open yourself. The permissions it asks for are listed in the [README](README.md#permissions).

## How it uses that data

The app sends what it read to **Forge LLMs**, Atlassian's hosted language model service, to write the ticket's story or answer your question. Forge LLMs runs on Atlassian's platform: the app makes no calls to servers outside Atlassian.

The Rovo agent passes the same sources to **Rovo**, Atlassian's own AI assistant, which writes the reply.

## What the app stores

- **One story per ticket**, in the app's Forge storage (Forge's Key-Value Store) on your site. A story includes its sentences and their sources: ticket keys, page titles and links, goal names and links, and, for cited comments, the comment's author name, date and text (up to 3,000 characters). The story is shared with other people who open the ticket, but only after the app checks, as them, that they can open every ticket, comment, page and goal it cites.
- Each saved story **expires after 30 days**, and is replaced whenever the ticket changes, on a new day, or when someone clicks **Rewrite**.
- **Answers** from "Ask this ticket" and the Rovo agent are **not stored**.
- **Logs** record one line per request: the ticket's id or key, whether a saved story was used and why, and counts such as tokens, sources and time taken. They never contain the story, the question, the answer, comments or names.

The app doesn't store Atlassian account IDs, email addresses or any data outside your site's Forge storage. Forge keeps that storage in the same location as your Jira site (data residency).

## Sharing

The app doesn't sell, share or send your data to anyone. The developer can't read your site's stored stories.

## Deleting data

- Saved stories are deleted automatically after 30 days.
- Uninstalling the app removes its storage. Atlassian keeps a soft-deleted copy for 28 days so an accidental uninstall can be recovered, then destroys it ([Forge data lifecycle](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/)).

## Contact

Questions or requests: open an issue at https://github.com/ghazalrs/ticket-story/issues.

Changes to this policy are made in this file, and its history shows every change.
