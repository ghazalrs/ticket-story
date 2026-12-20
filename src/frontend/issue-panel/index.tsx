import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  useProductContext,
  type LozengeProps,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type { Section, TicketData, TicketRef } from '../../types';
import type { Progress, Story, StoryResult, StorySentence, TicketLink, Verdict } from '../../story/types';
import { writtenAgo } from '../../story/cache-rules';
import { sourceLabel, sourceUrl } from '../../story/links';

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

// ---- The story ----

/** Shown for a section the sources say nothing about. */
const NOTHING_SAID = 'Nothing in the ticket or its pages says this.';

/** One model-written sentence, followed by a link to each of its sources. */
const SourcedSentence = ({ sentence, siteUrl }: { sentence: StorySentence; siteUrl: string }) => (
  <Inline space="space.075" alignBlock="baseline" shouldWrap>
    <Text>{sentence.text}</Text>
    {sentence.sources.map((ref, refIndex) => (
      <Link key={refIndex} href={sourceUrl(ref, siteUrl)} openNewTab>
        [{sourceLabel(ref)}]
      </Link>
    ))}
  </Inline>
);

/** Lozenge colors per verdict: green, yellow, red, grey. */
const VERDICT_APPEARANCE: Record<Verdict, LozengeProps['appearance']> = {
  'On track': 'success',
  'At risk': 'moved',
  Blocked: 'removed',
  Done: 'default',
};

/** Shown when the model gave no usable, sourced judgment. */
const NO_JUDGMENT = 'Not enough in the ticket or its pages to judge progress.';

/** "Open blockers: WHD-8 (To Do), …", from the app's own signals. */
const OpenBlockers = ({ blockers, siteUrl }: { blockers: TicketLink[]; siteUrl: string }) => (
  <Inline space="space.075" alignBlock="baseline" shouldWrap>
    <Text>Open blockers:</Text>
    {blockers.length === 0 ? <Text>none</Text> : null}
    {blockers.map((blocker) => (
      <Inline key={blocker.key} space="space.050" alignBlock="baseline">
        <Link href={`${siteUrl}/browse/${blocker.key}`} openNewTab>
          {blocker.key}
        </Link>
        <Text>{blocker.summary}</Text>
        <Lozenge appearance={statusAppearance(blocker.status)}>{blocker.status}</Lozenge>
      </Inline>
    ))}
  </Inline>
);

/** The progress judgment: verdict, reasons, open blockers and who to ask. */
const ProgressView = ({ progress, openBlockers, siteUrl }: { progress: Progress | null; openBlockers: TicketLink[]; siteUrl: string }) => (
  <Stack space="space.075">
    <Inline space="space.100" alignBlock="center">
      <Heading size="xsmall">Progress</Heading>
      {progress ? <Lozenge appearance={VERDICT_APPEARANCE[progress.verdict]} isBold>{progress.verdict}</Lozenge> : null}
    </Inline>
    {progress ? (
      progress.reasons.map((sentence, index) => <SourcedSentence key={index} sentence={sentence} siteUrl={siteUrl} />)
    ) : (
      <Text color="color.text.subtlest">{NO_JUDGMENT}</Text>
    )}
    <OpenBlockers blockers={openBlockers} siteUrl={siteUrl} />
    {progress && progress.whoToAsk.length > 0 ? (
      <Stack space="space.050">
        <Strong>Who to ask</Strong>
        {progress.whoToAsk.map((sentence, index) => (
          <SourcedSentence key={index} sentence={sentence} siteUrl={siteUrl} />
        ))}
      </Stack>
    ) : null}
  </Stack>
);

/** The progress judgment, then the five story sections; each sentence links to its sources. */
const StoryView = ({ story, siteUrl, cacheNotes }: { story: Story; siteUrl: string; cacheNotes: string[] }) => (
  <Stack space="space.200">
    <ProgressView progress={story.progress} openBlockers={story.openBlockers} siteUrl={siteUrl} />
    {story.sections.map((section) => (
      <Stack key={section.title} space="space.075">
        <Heading size="xsmall">{section.title}</Heading>
        {section.sentences.length === 0 ? (
          <Text color="color.text.subtlest">{NOTHING_SAID}</Text>
        ) : (
          section.sentences.map((sentence, index) => <SourcedSentence key={index} sentence={sentence} siteUrl={siteUrl} />)
        )}
      </Stack>
    ))}
    {[...story.notes, ...cacheNotes].map((note, index) => (
      <Text key={`note-${index}`} color="color.text.subtlest">
        Note: {note}
      </Text>
    ))}
    <Text color="color.text.subtlest">
      Written {writtenAgo(story.generatedAt, new Date())} by {story.model} from the ticket, its links, comments and pages.
      {story.droppedSentences > 0 ? ` ${story.droppedSentences} unsourced sentence(s) were left out.` : ''}
    </Text>
  </Stack>
);

type StoryState = { status: 'loading' } | { status: 'done'; result: Section<StoryResult> };

/**
 * The story. It loads on its own when the panel opens: the resolver serves the
 * shared cached story when it's fresh, and writes a new one otherwise.
 * "Rewrite story" asks for a new story even when the cached one is fresh.
 */
const StoryPanel = ({ siteUrl }: { siteUrl: string }) => {
  const [state, setState] = useState<StoryState>({ status: 'loading' });

  const load = (refresh: boolean) => {
    setState({ status: 'loading' });
    invoke<Section<StoryResult>>('getStory', { refresh })
      .then((response) => setState({ status: 'done', result: response as Section<StoryResult> }))
      .catch((error: unknown) =>
        setState({ status: 'done', result: { ok: false, error: error instanceof Error ? error.message : String(error) } }),
      );
  };

  useEffect(() => load(false), []);

  if (state.status === 'loading') {
    // A Spinner's label is only for screen readers, so say what's happening in visible text too.
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner label="Loading the story" />
        <Text color="color.text.subtlest">Loading the story. Writing a new one takes a few seconds.</Text>
      </Inline>
    );
  }
  if (!state.result.ok) {
    return (
      <SectionMessage appearance="error" title="Couldn't write the story">
        <Text>{state.result.error}</Text>
        <Button onClick={() => load(false)}>Try again</Button>
      </SectionMessage>
    );
  }
  const { story, cacheNotes } = state.result.value;
  return (
    <Stack space="space.150">
      <StoryView story={story} siteUrl={siteUrl} cacheNotes={cacheNotes} />
      <Inline>
        {/* Not called "Refresh": that reads like reloading the page, but this always writes (and bills) a new story. */}
        <Button onClick={() => load(true)}>Rewrite story</Button>
      </Inline>
    </Stack>
  );
};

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

  return (
    <Stack space="space.400">
      <StoryPanel siteUrl={context.siteUrl} />
      <TicketView ticket={result.value} siteUrl={context.siteUrl} />
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
