// Creates the hand-made test data for the raw ticket data spec's manual checks:
// an epic as WHD-1's parent, WHD-2 blocking WHD-1, 6 comments on WHD-1, and a
// Confluence page linked from WHD-1. Safe to rerun: it skips what already exists.
//
// Run: node --env-file=.env scripts/create-test-data.ts

const site = process.env.ATLASSIAN_SITE?.replace(/\/$/, '');
const email = process.env.ATLASSIAN_EMAIL;
const token = process.env.ATLASSIAN_API_TOKEN;
if (!site || !email || !token) {
  console.error('Set ATLASSIAN_SITE, ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN in .env (see .env.example).');
  process.exit(1);
}

const PROJECT = 'WHD';
const TICKET = 'WHD-1';
const auth = 'Basic ' + Buffer.from(`${email}:${token}`).toString('base64');

async function call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${site}${path}`, {
    method,
    headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}: ${text}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Returns the key of the WHD issue with this exact summary, creating it if needed. */
async function ensureIssue(summary: string, type: string): Promise<string> {
  const jql = `project = ${PROJECT} AND summary ~ "\\"${summary}\\""`;
  const found = await call('POST', '/rest/api/3/search/jql', { jql, fields: ['summary'], maxResults: 10 });
  const match = found.issues?.find((issue: any) => issue.fields.summary === summary);
  if (match) {
    console.log(`= ${match.key} "${summary}" already exists`);
    return match.key;
  }
  const created = await call('POST', '/rest/api/3/issue', {
    fields: { project: { key: PROJECT }, issuetype: { name: type }, summary },
  });
  console.log(`+ ${created.key} "${summary}" (${type})`);
  return created.key;
}

const paragraph = (...content: any[]) => ({ type: 'paragraph', content });
const text = (value: string) => ({ type: 'text', text: value });
const doc = (...content: any[]) => ({ type: 'doc', version: 1, content });

async function main() {
  const me = await call('GET', '/rest/api/3/myself');
  console.log(`Signed in as ${me.displayName}`);

  // 1. Epic as WHD-1's parent.
  const epic = await ensureIssue('Reliable webhook delivery', 'Epic');
  const ticket = await call('GET', `/rest/api/3/issue/${TICKET}?fields=parent,issuelinks`);
  if (ticket.fields.parent?.key === epic) {
    console.log(`= ${TICKET} parent is already ${epic}`);
  } else {
    await call('PUT', `/rest/api/3/issue/${TICKET}`, { fields: { parent: { key: epic } } });
    console.log(`+ ${TICKET} parent -> ${epic}`);
  }

  // 2. WHD-2 blocks WHD-1. Check from WHD-1's side, and fix the direction if Jira reversed it.
  const blocker = await ensureIssue('Add delivery attempts table', 'Task');
  const isBlockedBy = (links: any[]) =>
    links.some((l) => l.type.name === 'Blocks' && l.inwardIssue?.key === blocker);
  if (isBlockedBy(ticket.fields.issuelinks)) {
    console.log(`= ${TICKET} is already blocked by ${blocker}`);
  } else {
    await call('POST', '/rest/api/3/issueLink', {
      type: { name: 'Blocks' },
      inwardIssue: { key: blocker },
      outwardIssue: { key: TICKET },
    });
    let links = (await call('GET', `/rest/api/3/issue/${TICKET}?fields=issuelinks`)).fields.issuelinks;
    if (!isBlockedBy(links)) {
      // Jira read it the other way round: remove it and link with the sides swapped.
      const wrong = links.find((l: any) => l.type.name === 'Blocks' && l.outwardIssue?.key === blocker);
      if (wrong) await call('DELETE', `/rest/api/3/issueLink/${wrong.id}`);
      await call('POST', '/rest/api/3/issueLink', {
        type: { name: 'Blocks' },
        inwardIssue: { key: TICKET },
        outwardIssue: { key: blocker },
      });
      links = (await call('GET', `/rest/api/3/issue/${TICKET}?fields=issuelinks`)).fields.issuelinks;
    }
    if (!isBlockedBy(links)) throw new Error(`Couldn't make ${TICKET} "is blocked by" ${blocker}`);
    console.log(`+ ${TICKET} is blocked by ${blocker}`);
  }

  // 3. Six comments on WHD-1, oldest first.
  const comments = [
    doc(paragraph(text('Customers report missed order.created webhooks when their endpoint is briefly down.'))),
    doc(paragraph(text('We currently make one attempt and drop the event on failure.'))),
    doc(paragraph(text('Proposal: retry with exponential backoff, then dead-letter.'))),
    doc(
      paragraph(text('Backoff schedule we agreed on:')),
      { type: 'bulletList', content: ['1 minute', '10 minutes', '1 hour'].map((step) => ({
        type: 'listItem', content: [paragraph(text(step))],
      })) },
    ),
    doc(paragraph(text('Blocked until the delivery attempts table lands, we need somewhere to record attempts.'))),
    doc(paragraph(
      { type: 'mention', attrs: { id: me.accountId, text: `@${me.displayName}` } },
      text(' we retry only 3 times so a dead endpoint cannot back up the queue. See the decision page.'),
    )),
  ];
  const existing = await call('GET', `/rest/api/3/issue/${TICKET}/comment?maxResults=1`);
  if (existing.total >= comments.length) {
    console.log(`= ${TICKET} already has ${existing.total} comments`);
  } else {
    for (const body of comments) await call('POST', `/rest/api/3/issue/${TICKET}/comment`, { body });
    console.log(`+ ${comments.length} comments on ${TICKET}`);
  }

  // 4. A Confluence page, linked from WHD-1 the way Jira's "Link Confluence page" stores it.
  const PAGE_TITLE = 'Decision: webhook retry policy';
  const remote = await call('GET', `/rest/api/3/issue/${TICKET}/remotelink`);
  if (remote.some((l: any) => l.object?.title === PAGE_TITLE)) {
    console.log(`= ${TICKET} already links "${PAGE_TITLE}"`);
  } else {
    const spaces = await call('GET', '/wiki/api/v2/spaces?limit=25');
    const space = spaces.results.find((s: any) => s.type === 'personal') ?? spaces.results[0];
    if (!space) throw new Error('No Confluence space found to create the page in');
    const pages = await call('GET', `/wiki/api/v2/pages?title=${encodeURIComponent(PAGE_TITLE)}&space-id=${space.id}`);
    const page =
      pages.results[0] ??
      (await call('POST', '/wiki/api/v2/pages', {
        spaceId: space.id,
        status: 'current',
        title: PAGE_TITLE,
        body: {
          representation: 'storage',
          value: '<p>We retry failed webhook deliveries 3 times (1 minute, 10 minutes, 1 hour), then move the event to a dead-letter queue.</p>',
        },
      }));
    const url = `${site}/wiki/pages/viewpage.action?pageId=${page.id}`;
    await call('POST', `/rest/api/3/issue/${TICKET}/remotelink`, {
      globalId: `pageId=${page.id}`,
      application: { type: 'com.atlassian.confluence', name: 'System Confluence' },
      relationship: 'Wiki Page',
      object: { url, title: PAGE_TITLE },
    });
    console.log(`+ Confluence page "${PAGE_TITLE}" in ${space.name}, linked from ${TICKET}`);
  }

  console.log('Done.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
