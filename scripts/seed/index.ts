// Seeds the fictional Quillfern demo into the WHD project and the QENG space.
// Safe to rerun: it creates what's missing, updates what differs, and removes
// comments and links on seeded tickets that aren't in scripts/seed/data.ts.
//
// Run: npm run seed   (settings in .env, see .env.example)

import { AtlassianClient, RequestError, comparableHtml, comparableText, textToAdf, type MentionLookup } from './atlassian.ts';
import {
  DECISION_PAGE,
  GOAL_PAGE,
  pages as pageSeeds,
  people,
  space as spaceSeed,
  tickets as ticketSeeds,
  type PersonKey,
  type TicketSeed,
} from './data.ts';

const PROJECT = 'WHD';
const CONFLUENCE_APP = { type: 'com.atlassian.confluence', name: 'System Confluence' };

// ---- Output ----

const counts = { created: 0, updated: 0, removed: 0, unchanged: 0 };
const log = {
  created: (what: string) => (counts.created++, console.log(`+ ${what}`)),
  updated: (what: string) => (counts.updated++, console.log(`~ ${what}`)),
  removed: (what: string) => (counts.removed++, console.log(`- ${what}`)),
  unchanged: (what: string) => (counts.unchanged++, console.log(`= ${what}`)),
};

// ---- Settings and people ----

interface ResolvedPerson {
  key: PersonKey;
  accountId: string;
  displayName: string;
  /** Posts this person's comments as them, if their token is set. */
  client: AtlassianClient | null;
}

function setting(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

async function resolvePeople(client: AtlassianClient, site: string): Promise<Map<PersonKey, ResolvedPerson>> {
  const resolved = new Map<PersonKey, ResolvedPerson>();
  const problems: string[] = [];

  const me = await client.get('/rest/api/3/myself');
  resolved.set('you', { key: 'you', accountId: me.accountId, displayName: me.displayName, client: null });

  for (const person of people) {
    if (!person.envName) continue;
    const name = person.key[0].toUpperCase() + person.key.slice(1);
    const email = setting(`SEED_${person.envName}_EMAIL`);
    if (!email) {
      problems.push(`${name}: set SEED_${person.envName}_EMAIL in .env`);
      continue;
    }
    const matches = (await client.get(`/rest/api/3/user/search?query=${encodeURIComponent(email)}`)) as any[];
    const active = matches.filter((u) => u.active && u.accountType === 'atlassian');
    if (active.length !== 1) {
      problems.push(`${name}: no single active account found for SEED_${person.envName}_EMAIL (found ${active.length})`);
      continue;
    }
    const account = active[0];
    let personClient: AtlassianClient | null = null;
    const token = setting(`SEED_${person.envName}_TOKEN`);
    if (token) {
      personClient = new AtlassianClient(site, email, token);
      try {
        const self = await personClient.get('/rest/api/3/myself');
        if (self.accountId !== account.accountId) problems.push(`${name}: SEED_${person.envName}_TOKEN belongs to another account`);
      } catch (error) {
        problems.push(`${name}: SEED_${person.envName}_TOKEN was rejected (${(error as Error).message.slice(0, 80)})`);
      }
    }
    resolved.set(person.key, { key: person.key, accountId: account.accountId, displayName: account.displayName, client: personClient });
  }

  if (problems.length > 0) {
    console.error('Stopped before changing anything:');
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  return resolved;
}

// ---- Confluence ----

interface SeededPage {
  id: string;
  title: string;
  url: string;
}

function pageBody(body: string): string {
  const goalUrl = setting('SEED_GOAL_URL');
  if (goalUrl) return body.replaceAll('{{GOAL_URL}}', goalUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;'));
  // Without a goal URL, keep the link text and drop the link.
  return body.replace(/<a href="\{\{GOAL_URL\}\}">([^<]*)<\/a>/g, '$1');
}

async function ensureSpace(client: AtlassianClient): Promise<string> {
  const find = async () => (await client.get(`/wiki/api/v2/spaces?keys=${spaceSeed.key}`)).results?.[0];
  const existing = await find();
  if (existing) {
    log.unchanged(`space ${spaceSeed.key} "${spaceSeed.name}"`);
    return existing.id;
  }
  try {
    await client.request('POST', '/wiki/api/v2/spaces', { key: spaceSeed.key, name: spaceSeed.name });
  } catch (error) {
    if (!(error instanceof RequestError) || ![400, 404, 405, 501].includes(error.status)) throw error;
    // Fall back to the v1 API if v2 space creation isn't available on this site.
    await client.request('POST', '/wiki/rest/api/space', { key: spaceSeed.key, name: spaceSeed.name });
  }
  const created = await find();
  if (!created) throw new Error(`Created space ${spaceSeed.key} but can't find it`);
  log.created(`space ${spaceSeed.key} "${spaceSeed.name}"`);
  return created.id;
}

async function ensurePages(client: AtlassianClient, spaceId: string): Promise<Map<string, SeededPage>> {
  const listing = await client.get(`/wiki/api/v2/spaces/${spaceId}/pages?limit=250`);
  const byTitle = new Map<string, any>((listing.results ?? []).map((p: any) => [p.title, p]));
  const seeded = new Map<string, SeededPage>();

  for (const seed of pageSeeds) {
    const body = pageBody(seed.body);
    const found = byTitle.get(seed.title);
    let page: any;
    if (!found) {
      page = await client.request('POST', '/wiki/api/v2/pages', {
        spaceId,
        status: 'current',
        title: seed.title,
        body: { representation: 'storage', value: body },
      });
      log.created(`page "${seed.title}"`);
    } else {
      page = await client.get(`/wiki/api/v2/pages/${found.id}?body-format=storage`);
      if (comparableHtml(page.body?.storage?.value ?? '') === comparableHtml(body)) {
        log.unchanged(`page "${seed.title}"`);
      } else {
        page = await client.request('PUT', `/wiki/api/v2/pages/${found.id}`, {
          id: found.id,
          status: 'current',
          title: seed.title,
          body: { representation: 'storage', value: body },
          version: { number: page.version.number + 1, message: 'Updated by the seed script' },
        });
        log.updated(`page "${seed.title}"`);
      }
    }
    seeded.set(seed.title, { id: String(page.id), title: seed.title, url: `${client.site}/wiki${page._links.webui}` });
  }
  return seeded;
}

/** Deletes the test copy of the decision page from earlier testing, in personal spaces only. */
async function removePersonalTestPage(client: AtlassianClient) {
  const personal = (await client.get('/wiki/api/v2/spaces?type=personal&limit=25')).results ?? [];
  for (const space of personal) {
    const found = await client.get(`/wiki/api/v2/spaces/${space.id}/pages?title=${encodeURIComponent(DECISION_PAGE)}`);
    for (const page of found.results ?? []) {
      await client.request('DELETE', `/wiki/api/v2/pages/${page.id}`);
      log.removed(`test page "${DECISION_PAGE}" in personal space "${space.name}"`);
    }
  }
}

// ---- Jira tickets ----

const ISSUE_FIELDS = ['summary', 'description', 'issuetype', 'status', 'assignee', 'reporter', 'duedate', 'parent', 'issuelinks'];

async function fetchProjectIssues(client: AtlassianClient): Promise<any[]> {
  const issues: any[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.request('POST', '/rest/api/3/search/jql', {
      jql: `project = ${PROJECT} ORDER BY key ASC`,
      fields: ISSUE_FIELDS,
      maxResults: 100,
      ...(nextPageToken ? { nextPageToken } : {}),
    });
    issues.push(...page.issues);
    nextPageToken = page.nextPageToken;
  } while (nextPageToken);
  return issues;
}

async function setStatus(client: AtlassianClient, key: string, status: string) {
  const { transitions } = await client.get(`/rest/api/3/issue/${key}/transitions`);
  const transition = transitions.find((t: any) => t.to?.name?.toLowerCase() === status.toLowerCase());
  if (!transition) {
    const options = transitions.map((t: any) => t.to?.name).join(', ');
    throw new Error(`${key}: no transition to "${status}" (available: ${options})`);
  }
  await client.request('POST', `/rest/api/3/issue/${key}/transitions`, { transition: { id: transition.id } });
}

async function ensureTickets(
  client: AtlassianClient,
  person: (key: PersonKey) => ResolvedPerson,
  mention: MentionLookup,
): Promise<Map<string, string>> {
  const existing = await fetchProjectIssues(client);
  const keyBySummary = new Map<string, string>();

  for (const seed of ticketSeeds) {
    const issue = seed.key
      ? existing.find((i) => i.key === seed.key)
      : existing.find((i) => i.fields.summary === seed.summary);
    if (seed.key && !issue) throw new Error(`${seed.key} doesn't exist in ${PROJECT}`);

    const parentKey = seed.parent ? keyBySummary.get(seed.parent) : undefined;
    if (seed.parent && !parentKey) throw new Error(`Parent "${seed.parent}" of "${seed.summary}" wasn't seeded first`);
    const description = textToAdf(seed.description, mention);
    const assignee = seed.assignee ? { accountId: person(seed.assignee).accountId } : null;
    const reporter = { accountId: person(seed.reporter).accountId };

    if (!issue) {
      const created = await client.request('POST', '/rest/api/3/issue', {
        fields: {
          project: { key: PROJECT },
          issuetype: { name: seed.type },
          summary: seed.summary,
          description,
          assignee,
          reporter,
          duedate: seed.due,
          ...(parentKey ? { parent: { key: parentKey } } : {}),
        },
      });
      keyBySummary.set(seed.summary, created.key);
      if (seed.status !== 'To Do') await setStatus(client, created.key, seed.status);
      log.created(`${created.key} "${seed.summary}" (${seed.type}, ${seed.status})`);
      continue;
    }

    keyBySummary.set(seed.summary, issue.key);
    const f = issue.fields;
    if (f.issuetype?.name !== seed.type) {
      throw new Error(`${issue.key} is a ${f.issuetype?.name}, but the seed says ${seed.type}; change it in Jira or in data.ts`);
    }
    const changes: Record<string, unknown> = {};
    if (f.summary !== seed.summary) changes.summary = seed.summary;
    if (comparableText(f.description) !== comparableText(description)) changes.description = description;
    if ((f.assignee?.accountId ?? null) !== (assignee?.accountId ?? null)) changes.assignee = assignee;
    if (f.reporter?.accountId !== reporter.accountId) changes.reporter = reporter;
    if ((f.duedate ?? null) !== seed.due) changes.duedate = seed.due;
    if ((f.parent?.key ?? undefined) !== parentKey) changes.parent = parentKey ? { key: parentKey } : null;
    const statusChanged = f.status?.name !== seed.status;

    if (Object.keys(changes).length > 0) await client.request('PUT', `/rest/api/3/issue/${issue.key}`, { fields: changes });
    if (statusChanged) await setStatus(client, issue.key, seed.status);
    const changed = [...Object.keys(changes), ...(statusChanged ? ['status'] : [])];
    if (changed.length > 0) log.updated(`${issue.key} "${seed.summary}" (${changed.join(', ')})`);
    else log.unchanged(`${issue.key} "${seed.summary}"`);
  }
  return keyBySummary;
}

// ---- Issue links ----

/** A link in absolute terms: for Blocks, `a` blocks `b`; for Relates, `a` and `b` sorted. */
function linkId(type: string, a: string, b: string): string {
  return type === 'Relates' ? `Relates:${[a, b].sort().join('|')}` : `${type}:${a}>${b}`;
}

async function ensureLinks(client: AtlassianClient, keyBySummary: Map<string, string>) {
  const seededKeys = new Set(keyBySummary.values());
  const wanted = new Map<string, { type: string; a: string; b: string }>();
  for (const seed of ticketSeeds) {
    for (const link of seed.links ?? []) {
      const a = keyBySummary.get(seed.summary)!;
      const b = keyBySummary.get(link.to)!;
      wanted.set(linkId(link.type, a, b), { type: link.type, a, b });
    }
  }

  // Read existing links from each seeded ticket's side. From ticket T's side,
  // an entry with outwardIssue X means "T <outward> X" (T blocks X), and an
  // entry with inwardIssue X means "X <outward> T" (X blocks T).
  const readExisting = async () => {
    const found = new Map<string, { id: string; label: string }>();
    for (const key of seededKeys) {
      const issue = await client.get(`/rest/api/3/issue/${key}?fields=issuelinks`);
      for (const link of issue.fields.issuelinks ?? []) {
        const [a, b] = link.outwardIssue ? [key, link.outwardIssue.key] : [link.inwardIssue.key, key];
        found.set(linkId(link.type.name, a, b), { id: link.id, label: `${a} ${link.type.outward} ${b}` });
      }
    }
    return found;
  };

  const existing = await readExisting();
  for (const [id, link] of existing) {
    if (wanted.has(id)) log.unchanged(`link ${link.label}`);
    else {
      await client.request('DELETE', `/rest/api/3/issueLink/${link.id}`);
      log.removed(`link ${link.label}`);
    }
  }
  const toCreate = [...wanted].filter(([id]) => !existing.has(id));
  for (const [, link] of toCreate) {
    // Jira's create-link API names the issue on the outward side ("blocks") inwardIssue.
    await client.request('POST', '/rest/api/3/issueLink', {
      type: { name: link.type },
      inwardIssue: { key: link.a },
      outwardIssue: { key: link.b },
    });
    log.created(`link ${link.a} ${link.type === 'Blocks' ? 'blocks' : 'relates to'} ${link.b}`);
  }

  if (toCreate.length > 0) {
    const after = await readExisting();
    const missing = [...wanted.keys()].filter((id) => !after.has(id));
    if (missing.length > 0) throw new Error(`Links not as expected after creating them: ${missing.join(', ')}`);
  }
}

// ---- Links to Confluence pages ----

async function ensurePageLinks(client: AtlassianClient, keyBySummary: Map<string, string>, seededPages: Map<string, SeededPage>) {
  for (const seed of ticketSeeds) {
    const key = keyBySummary.get(seed.summary)!;
    const wanted = new Map((seed.pages ?? []).map((title) => [seededPages.get(title)!.url, seededPages.get(title)!]));
    const existing = (await client.get(`/rest/api/3/issue/${key}/remotelink`)) as any[];

    for (const link of existing) {
      const page = wanted.get(link.object?.url);
      if (page && link.object?.title === page.title && link.application?.type === CONFLUENCE_APP.type) {
        wanted.delete(link.object.url);
        log.unchanged(`${key} links "${page.title}"`);
      } else {
        await client.request('DELETE', `/rest/api/3/issue/${key}/remotelink/${link.id}`);
        log.removed(`${key} link to "${link.object?.title ?? link.object?.url}"`);
      }
    }
    for (const page of wanted.values()) {
      await client.request('POST', `/rest/api/3/issue/${key}/remotelink`, {
        globalId: `pageId=${page.id}`,
        application: CONFLUENCE_APP,
        relationship: 'Wiki Page',
        object: { url: page.url, title: page.title },
      });
      log.created(`${key} links "${page.title}"`);
    }
  }
}

// ---- Comments ----

async function fetchComments(client: AtlassianClient, key: string): Promise<any[]> {
  const comments: any[] = [];
  let startAt = 0;
  for (;;) {
    const page = await client.get(`/rest/api/3/issue/${key}/comment?orderBy=created&startAt=${startAt}&maxResults=100`);
    comments.push(...page.comments);
    startAt += page.comments.length;
    if (page.comments.length === 0 || startAt >= page.total) return comments;
  }
}

async function ensureComments(
  client: AtlassianClient,
  keyBySummary: Map<string, string>,
  person: (key: PersonKey) => ResolvedPerson,
  mention: MentionLookup,
) {
  for (const seed of ticketSeeds) {
    const key = keyBySummary.get(seed.summary)!;
    const wanted = (seed.comments ?? []).map((comment) => {
      const author = person(comment.author);
      const postAs = comment.author === 'you' || author.client ? author : person('you');
      // Without the teammate's own token, the comment is posted as you and says who wrote it.
      const text = postAs === author ? comment.text : `(${author.displayName}) ${comment.text}`;
      const body = textToAdf(text, mention);
      return { postAs, body, signature: `${postAs.accountId}|${comparableText(body)}` };
    });
    const existing = await fetchComments(client, key);
    const existingSignatures = existing.map((c) => `${c.author?.accountId}|${comparableText(c.body)}`);

    if (existingSignatures.join('\n') === wanted.map((w) => w.signature).join('\n')) {
      if (wanted.length > 0) log.unchanged(`${key} ${wanted.length} comments`);
      continue;
    }
    // Different or out of order: replace them all so the story reads in order.
    for (const comment of existing) await client.request('DELETE', `/rest/api/3/issue/${key}/comment/${comment.id}`);
    for (const comment of wanted) {
      await (comment.postAs.client ?? client).request('POST', `/rest/api/3/issue/${key}/comment`, { body: comment.body });
    }
    if (existing.length === 0) log.created(`${key} ${wanted.length} comments`);
    else if (wanted.length === 0) log.removed(`${key} ${existing.length} comments`);
    else log.updated(`${key} comments (${existing.length} replaced with ${wanted.length})`);
  }
}

// ---- Main ----

async function main() {
  const site = setting('ATLASSIAN_SITE')?.replace(/\/$/, '');
  const email = setting('ATLASSIAN_EMAIL');
  const token = setting('ATLASSIAN_API_TOKEN');
  if (!site || !email || !token) {
    console.error('Set ATLASSIAN_SITE, ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN in .env (see .env.example).');
    process.exit(1);
  }
  const client = new AtlassianClient(site, email, token);

  const resolved = await resolvePeople(client, site);
  const person = (key: PersonKey) => resolved.get(key)!;
  const mention: MentionLookup = (key) => person(key as PersonKey);
  console.log(`Seeding as ${person('you').displayName}, with ${[...resolved.values()].filter((p) => p.key !== 'you').map((p) => `${p.displayName}${p.client ? '' : ' (comments posted as you)'}`).join(', ')}`);

  const spaceId = await ensureSpace(client);
  const seededPages = await ensurePages(client, spaceId);
  if (!setting('SEED_GOAL_URL')) console.log(`  Note: SEED_GOAL_URL isn't set, so "${GOAL_PAGE}" doesn't link the Atlassian Goal.`);

  const keyBySummary = await ensureTickets(client, person, mention);
  await ensureLinks(client, keyBySummary);
  await ensurePageLinks(client, keyBySummary, seededPages);
  await ensureComments(client, keyBySummary, person, mention);
  await removePersonalTestPage(client);

  console.log(`\nDone: ${counts.created} created, ${counts.updated} updated, ${counts.removed} removed, ${counts.unchanged} unchanged.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
