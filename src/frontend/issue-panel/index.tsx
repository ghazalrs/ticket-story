import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  useProductContext,
  type LozengeProps,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type { Section, TicketData, TicketRef } from '../../types';

// ---- Small helpers ----

/** Colors a status the way Jira does for the common cases. */
function statusAppearance(status: string): LozengeProps['appearance'] {
  const name = status.toLowerCase();
  if (name === 'done' || name === 'closed' || name === 'resolved') return 'success';
  if (name.includes('progress') || name.includes('review')) return 'inprogress';
  return 'default';
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

// ---- Pieces of the panel ----

/** One referenced ticket: linked key, summary and status. */
const TicketLine = ({ ticket, siteUrl, prefix }: { ticket: TicketRef; siteUrl: string; prefix?: string }) => (
  <Inline space="space.100" alignBlock="center" shouldWrap>
    {prefix ? <Text>{prefix}</Text> : null}
    <Link href={`${siteUrl}/browse/${ticket.key}`}>{ticket.key}</Link>
    <Text>{ticket.summary}</Text>
    <Lozenge appearance={statusAppearance(ticket.status)}>{ticket.status}</Lozenge>
  </Inline>
);

/** A titled section with its items, or "None" when there are none. */
const PanelSection = ({ title, children }: { title: string; children: React.ReactNode[] }) => (
  <Stack space="space.100">
    <Heading size="xsmall">{title}</Heading>
    {children.length > 0 ? children : <Text color="color.text.subtlest">None</Text>}
  </Stack>
);

/** A section whose data came from a separate API call that may have failed. */
function loaded<T>(section: Section<T>, render: (value: T) => React.ReactNode[]): React.ReactNode[] {
  return section.ok
    ? render(section.value)
    : [<Text key="error" color="color.text.danger">Couldn't load: {section.error}</Text>];
}

const TicketView = ({ ticket, siteUrl }: { ticket: TicketData; siteUrl: string }) => (
  <Stack space="space.200">
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <Text weight="bold">
          {ticket.key} · {ticket.type}
        </Text>
        <Lozenge appearance={statusAppearance(ticket.status)}>{ticket.status}</Lozenge>
      </Inline>
      <Text>
        Assignee: {ticket.assignee ?? 'Unassigned'} · Reporter: {ticket.reporter ?? 'Unknown'}
      </Text>
      <Text color="color.text.subtle">
        Created {formatDate(ticket.created)} · Updated {formatDate(ticket.updated)}
      </Text>
    </Stack>

    <PanelSection title="Parent">
      {ticket.parent
        ? [<TicketLine key="parent" ticket={ticket.parent} siteUrl={siteUrl} prefix={ticket.parent.type} />]
        : []}
    </PanelSection>

    <PanelSection title="Linked tickets">
      {ticket.links.map((link) => (
        <TicketLine key={`${link.relationship}-${link.key}`} ticket={link} siteUrl={siteUrl} prefix={link.relationship} />
      ))}
    </PanelSection>

    <PanelSection title="Subtasks">
      {ticket.subtasks.map((subtask) => (
        <TicketLine key={subtask.key} ticket={subtask} siteUrl={siteUrl} />
      ))}
    </PanelSection>

    <PanelSection title="Confluence pages">
      {loaded(ticket.confluencePages, (pages) =>
        pages.map((page) => (
          <Link key={page.url} href={page.url} openNewTab>
            {page.title}
          </Link>
        )),
      )}
    </PanelSection>

    <PanelSection title={ticket.comments.ok ? `Comments (${ticket.comments.value.total})` : 'Comments'}>
      {loaded(ticket.comments, ({ total, latest }) => [
        ...latest.map((comment, index) => (
          <Stack key={`${comment.created}-${index}`} space="space.050">
            <Text weight="medium">
              {comment.author} · {formatDate(comment.created)}
            </Text>
            {/* Text joins line breaks, so each line of the comment gets its own Text. */}
            {(comment.text || '(empty comment)').split('\n').map((line, lineIndex) => (
              <Text key={lineIndex}>{line}</Text>
            ))}
          </Stack>
        )),
        ...(total > latest.length
          ? [<Text key="more" color="color.text.subtlest">Showing the newest {latest.length} of {total}.</Text>]
          : []),
      ])}
    </PanelSection>
  </Stack>
);

// ---- The panel ----

const App = () => {
  const context = useProductContext();
  const [result, setResult] = useState<Section<TicketData> | null>(null);

  useEffect(() => {
    invoke<Section<TicketData>>('getTicketData')
      // Without the metadata option, invoke resolves to the resolver's return value.
      .then((response) => setResult(response as Section<TicketData>))
      .catch((error: unknown) =>
        setResult({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      );
  }, []);

  if (!result || !context) return <Spinner label="Loading ticket data" />;

  if (!result.ok) {
    return (
      <SectionMessage appearance="error" title="Couldn't load this ticket">
        <Text>{result.error}</Text>
      </SectionMessage>
    );
  }

  return <TicketView ticket={result.value} siteUrl={context.siteUrl} />;
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
