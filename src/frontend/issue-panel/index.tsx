import React, { createContext, useContext, useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Heading,
  Inline,
  Link,
  LinkButton,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  Textfield,
  useProductContext,
  type LozengeProps,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type { Section } from '../../types';
import type { Progress, SourceRef, Story, StoryResult, StorySentence, TicketLink, Verdict } from '../../story/types';
import { writtenAgo } from '../../story/cache-rules';
import { MAX_QUESTION_CHARS, NO_ANSWER } from '../../ask/answer';
import type { Answer } from '../../ask/service';
import { sourceLabel, sourceUrl } from '../../story/links';

// ---- Small helpers ----

/** Colors a status the way Jira does for the common cases. */
function statusAppearance(status: string): LozengeProps['appearance'] {
  const name = status.toLowerCase();
  if (name === 'done' || name === 'closed' || name === 'resolved') return 'success';
  if (name.includes('progress') || name.includes('review')) return 'inprogress';
  return 'default';
}

// ---- The story ----

/** Shown for a section the sources say nothing about. */
const NOTHING_SAID = 'Nothing in the ticket or its pages says this.';

/** One model-written sentence, followed by a link to each of its sources. */
/** A comment source, the kind the panel opens in its own window. */
type CommentRef = Extract<SourceRef, { kind: 'comment' }>;

/**
 * What every sourced sentence needs, shared through React context instead of
 * being passed down through each component:
 *   - siteUrl builds links to tickets and comments;
 *   - currentKey is the ticket the panel is on: links to it are hidden, since the reader is already there;
 *   - openComment shows a cited comment in the panel's window.
 */
interface Sources {
  siteUrl: string;
  currentKey: string;
  openComment: (ref: CommentRef) => void;
}
const SourcesContext = createContext<Sources>({ siteUrl: '', currentKey: '', openComment: () => undefined });

/**
 * One model-written sentence, followed by its sources (at most two; see
 * MAX_SOURCES_PER_SENTENCE). Tickets and pages are links that open in a new
 * tab. Comments open in a window inside the panel instead: a link would open
 * this same ticket in a new tab, where Jira scrolls to the comment and then our
 * panel loads and pushes it out of view. UI Kit's Link can't run code on click,
 * so comments are a LinkButton (which UI Kit draws grey, not as a blue link).
 */
const SourcedSentence = ({ sentence }: { sentence: StorySentence }) => {
  const { siteUrl, currentKey, openComment } = useContext(SourcesContext);
  const shown = sentence.sources.filter((ref) => !(ref.kind === 'ticket' && ref.key === currentKey));
  return (
    <Inline space="space.075" alignBlock="baseline" shouldWrap>
      <Text>{sentence.text}</Text>
      {shown.map((ref, refIndex) =>
        ref.kind === 'comment' ? (
          <LinkButton key={refIndex} appearance="link" spacing="none" onClick={() => openComment(ref)}>
            [{sourceLabel(ref)}]
          </LinkButton>
        ) : (
          <Link key={refIndex} href={sourceUrl(ref, siteUrl)} openNewTab>
            [{sourceLabel(ref)}]
          </Link>
        ),
      )}
    </Inline>
  );
};

/** "Dec 19, 2026" in the viewer's locale, or the raw value if it isn't a date. */
function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

/** The cited comment in a window: author and date, the full text, and a link to it in Jira. */
const CommentWindow = ({
  comment,
  siteUrl,
  onClose,
}: {
  comment: CommentRef;
  siteUrl: string;
  onClose: () => void;
}) => (
  <Modal onClose={onClose}>
    <ModalHeader>
      <ModalTitle>{comment.author}</ModalTitle>
    </ModalHeader>
    <ModalBody>
      <Stack space="space.100">
        <Text color="color.text.subtlest">
          Commented on {comment.key} · {formatDate(comment.created)}
        </Text>
        {/* Text doesn't keep line breaks, so each line of the comment is its own Text. */}
        {comment.text.split('\n').map((line, index) => (
          <Text key={index}>{line}</Text>
        ))}
      </Stack>
    </ModalBody>
    <ModalFooter>
      <Inline space="space.100" alignBlock="center">
        <LinkButton appearance="subtle" href={sourceUrl(comment, siteUrl)} target="_blank">
          Open in Jira
        </LinkButton>
        {/* The window must focus something when it opens (UI Kit can't focus the window itself), so it focuses
            Close: Esc or Enter closes it, the usual pattern in Atlassian dialogs. Safari draws a ring around it. */}
        <Button appearance="primary" autoFocus onClick={onClose}>
          Close
        </Button>
      </Inline>
    </ModalFooter>
  </Modal>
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
const ProgressView = ({
  progress,
  openBlockers,
  siteUrl,
}: {
  progress: Progress | null;
  openBlockers: TicketLink[];
  siteUrl: string;
}) => (
  <Stack space="space.075">
    <Inline space="space.100" alignBlock="center">
      <Heading size="xsmall">Progress</Heading>
      {progress ? (
        <Lozenge appearance={VERDICT_APPEARANCE[progress.verdict]} isBold>
          {progress.verdict}
        </Lozenge>
      ) : null}
    </Inline>
    {progress ? (
      progress.reasons.map((sentence, index) => <SourcedSentence key={index} sentence={sentence} />)
    ) : (
      <Text color="color.text.subtlest">{NO_JUDGMENT}</Text>
    )}
    <OpenBlockers blockers={openBlockers} siteUrl={siteUrl} />
    {progress && progress.whoToAsk.length > 0 ? (
      <Stack space="space.050">
        <Strong>Who to ask</Strong>
        {progress.whoToAsk.map((sentence, index) => (
          <SourcedSentence key={index} sentence={sentence} />
        ))}
      </Stack>
    ) : null}
  </Stack>
);

/** The progress judgment, then the five story sections; each sentence links to its sources. */
const StoryView = ({
  story,
  siteUrl,
  currentKey,
  cacheNotes,
  onRewrite,
}: {
  story: Story;
  siteUrl: string;
  currentKey: string;
  cacheNotes: string[];
  onRewrite: () => void;
}) => {
  // The comment shown in the window, or null when the window is closed.
  const [openComment, setOpenComment] = useState<CommentRef | null>(null);
  return (
    <SourcesContext.Provider value={{ siteUrl, currentKey, openComment: setOpenComment }}>
      <Stack space="space.200">
        <ModalTransition>
          {openComment ? (
            <CommentWindow comment={openComment} siteUrl={siteUrl} onClose={() => setOpenComment(null)} />
          ) : null}
        </ModalTransition>
        <ProgressView progress={story.progress} openBlockers={story.openBlockers} siteUrl={siteUrl} />
        {story.sections.map((section) => (
          <Stack key={section.title} space="space.075">
            <Heading size="xsmall">{section.title}</Heading>
            {section.sentences.length === 0 ? (
              <Text color="color.text.subtlest">{NOTHING_SAID}</Text>
            ) : (
              section.sentences.map((sentence, index) => <SourcedSentence key={index} sentence={sentence} />)
            )}
          </Stack>
        ))}
        {[...story.notes, ...cacheNotes].map((note, index) => (
          <Text key={`note-${index}`} color="color.text.subtlest">
            Note: {note}
          </Text>
        ))}
        {/* One quiet line: how fresh the story is, and a small button to write a new one.
        The model, token counts and dropped sentences go to the logs instead (see story/service.ts). */}
        <Inline space="space.075" alignBlock="center">
          <Text color="color.text.subtlest">Written {writtenAgo(story.generatedAt, new Date())} ·</Text>
          {/* Not called "Refresh": that reads like reloading the page, but this always writes (and bills) a new story. */}
          <Button appearance="subtle" spacing="compact" onClick={onRewrite}>
            Rewrite
          </Button>
        </Inline>
        {/* Inside the provider, so answer sentences get the same links and comment window. */}
        <AskBox />
      </Stack>
    </SourcesContext.Provider>
  );
};

// ---- Ask this ticket ----

type AskState = { status: 'idle' } | { status: 'asking' } | { status: 'done'; result: Section<Answer> };

/**
 * A question box under the story. Each question is answered from the same
 * sources as the story and billed, so nothing is sent until Ask is pressed.
 * A new question replaces the previous answer; nothing is saved.
 */
const AskBox = () => {
  const [question, setQuestion] = useState('');
  const [state, setState] = useState<AskState>({ status: 'idle' });

  const ask = () => {
    setState({ status: 'asking' });
    invoke<Section<Answer>>('askTicket', { question })
      .then((response) => setState({ status: 'done', result: response as Section<Answer> }))
      .catch((error: unknown) =>
        setState({
          status: 'done',
          result: { ok: false, error: error instanceof Error ? error.message : String(error) },
        }),
      );
  };

  return (
    <Stack space="space.100">
      <Heading size="xsmall">Ask this ticket</Heading>
      <Inline space="space.100" alignBlock="center">
        <Textfield
          placeholder="For example: why does it retry only 3 times?"
          value={question}
          maxLength={MAX_QUESTION_CHARS}
          onChange={(event) => setQuestion((event.target as HTMLInputElement).value)}
        />
        <Button appearance="primary" isDisabled={state.status === 'asking' || question.trim() === ''} onClick={ask}>
          Ask
        </Button>
      </Inline>
      {state.status === 'asking' ? (
        <Inline space="space.100" alignBlock="center">
          <Spinner label="Answering" />
          <Text color="color.text.subtlest">Answering.</Text>
        </Inline>
      ) : null}
      {state.status === 'done' && !state.result.ok ? <Text color="color.text.danger">{state.result.error}</Text> : null}
      {state.status === 'done' && state.result.ok ? (
        state.result.value.sentences.length === 0 ? (
          <Text color="color.text.subtlest">{NO_ANSWER}</Text>
        ) : (
          state.result.value.sentences.map((sentence, index) => <SourcedSentence key={index} sentence={sentence} />)
        )
      ) : null}
    </Stack>
  );
};

type StoryState = { status: 'loading' } | { status: 'done'; result: Section<StoryResult> };

/**
 * The story. It loads on its own when the panel opens: the resolver serves the
 * shared cached story when it's fresh, and writes a new one otherwise.
 * "Rewrite" asks for a new story even when the cached one is fresh.
 */
const StoryPanel = ({ siteUrl, currentKey }: { siteUrl: string; currentKey: string }) => {
  const [state, setState] = useState<StoryState>({ status: 'loading' });

  const load = (refresh: boolean) => {
    setState({ status: 'loading' });
    invoke<Section<StoryResult>>('getStory', { refresh })
      .then((response) => setState({ status: 'done', result: response as Section<StoryResult> }))
      .catch((error: unknown) =>
        setState({
          status: 'done',
          result: {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          },
        }),
      );
  };

  useEffect(() => load(false), []);

  if (state.status === 'loading') {
    // A Spinner's label is only for screen readers, so say what's happening in visible text too.
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner label="Loading the story" />
        <Text color="color.text.subtlest">Loading the story.</Text>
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
    <StoryView
      story={story}
      siteUrl={siteUrl}
      currentKey={currentKey}
      cacheNotes={cacheNotes}
      onRewrite={() => load(true)}
    />
  );
};

// ---- The panel ----

/**
 * The panel is the story: the progress judgment and the five sections, with
 * source links. (The raw ticket data shown in Phase 1 was removed: Jira already
 * shows it on the same page, and the source links lead to the rest.)
 */
const App = () => {
  // siteUrl builds the links to tickets and comments (resolvers don't know it);
  // the issue key lets sentences hide links to the ticket the reader is already on.
  const context = useProductContext();
  if (!context) return <Spinner label="Loading" />;
  const currentKey: unknown = context.extension?.issue?.key;
  return <StoryPanel siteUrl={context.siteUrl} currentKey={typeof currentKey === 'string' ? currentKey : ''} />;
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
