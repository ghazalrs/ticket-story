import React, { createContext, useContext, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Icon,
  Inline,
  LinkButton,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  Pressable,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  useProductContext,
  xcss,
  type LozengeProps,
} from '@forge/react';
import { invoke, router } from '@forge/bridge';
import type { Section } from '../../types';
import type {
  PersonToAsk,
  Progress,
  SourceRef,
  Story,
  StoryResult,
  StorySentence,
  TicketLink,
  Verdict,
} from '../../story/types';
import { writtenAgo } from '../../story/cache-rules';
import { MAX_QUESTION_CHARS, NO_ANSWER } from '../../ask/answer';
import type { Answer } from '../../ask/service';
import { sourceLabel, sourceUrl } from '../../story/links';
import { datesLine, groupBySources, initials } from '../../story/summary';

// The panel's layout (specs/2026-12-20-ui-polish.md):
//
//   ┌ Verdict card ───────────────────────────────┐  always visible: verdict, date line, first reason
//   └─────────────────────────────────────────────┘
//   [ Progress ] [ Story ] [ Ask ]                    tabs keep the panel short
//   …the selected tab…
//   Written 16 hours ago                   Rewrite    footer
//
// Every model-written sentence is followed by "source chips": small buttons
// with an icon that open the ticket, page or comment it came from.

// ---- Styles ----
// UI Kit has no CSS; `xcss` takes design tokens for the few things Box props can't set.

/** A tab panel lays its content out in a row, so each panel's box must ask for the full width. */
const tabPanelStyle = xcss({ width: '100%' });

/** A source chip: a thin rounded border, and a grey wash on hover so it reads as clickable. */
const chipStyle = xcss({
  borderWidth: '1px',
  borderStyle: 'solid',
  borderColor: 'color.border',
  borderRadius: '4px',
  ':hover': { backgroundColor: 'color.background.neutral.subtle.hovered' },
});

/** Rounded corners for the verdict card and the answer box. */
const cardStyle = xcss({ borderRadius: '8px' });

/**
 * A round 24px avatar with initials (UI Kit has no avatar for names without an account id).
 * Box can't be a flex container, so the letters are centered by an Inline across the width
 * and by padding from above and below (small text is 16px tall: 4 + 16 + 4 = 24).
 */
const avatarStyle = xcss({ width: '24px', minWidth: '24px', borderRadius: '12px' });

// ---- Small helpers ----

/** Colors a status the way Jira does for the common cases. */
function statusAppearance(status: string): LozengeProps['appearance'] {
  const name = status.toLowerCase();
  if (name === 'done' || name === 'closed' || name === 'resolved') return 'success';
  if (name.includes('progress') || name.includes('review')) return 'inprogress';
  return 'default';
}

/** "Dec 19, 2026" in the viewer's locale, or the raw value if it isn't a date. */
function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

/** A small heading above a group of lines, such as "Who to ask" or "Decisions" (14px, a step above the body's weight). */
const Label = ({ children }: { children: string }) => (
  <Heading size="xsmall" as="h4">
    {children}
  </Heading>
);

// ---- Sources ----

/** A comment source, the kind the panel opens in its own window. */
type CommentRef = Extract<SourceRef, { kind: 'comment' }>;

/**
 * What every source chip needs, shared through React context instead of being
 * passed down through each component:
 *   - siteUrl builds links to tickets and comments;
 *   - currentKey is the ticket the panel is on: chips for it are hidden, since the reader is already there;
 *   - openComment shows a cited comment in the panel's window.
 */
interface Sources {
  siteUrl: string;
  currentKey: string;
  openComment: (ref: CommentRef) => void;
}
const SourcesContext = createContext<Sources>({ siteUrl: '', currentKey: '', openComment: () => undefined });

/** The icon on each kind of chip. */
const CHIP_ICON = { ticket: 'issue', comment: 'comment', page: 'page', goal: 'goal' } as const;

/**
 * One source as a small bordered chip with an icon and a short label ("Maya, Dec 18", a page title, "WHD-2").
 * Every kind looks the same:
 *   - a ticket, page or goal opens in this tab (`router.navigate`); Back returns to the ticket. A new tab isn't
 *     possible here: opening one from code (`router.open`) is blocked as a pop-up, because the click reaches
 *     our code through Forge's bridge and the browser no longer counts it as the user's click. And a real
 *     link can't look like the chip (UI Kit's Link can't be grey, and LinkButton is button-sized).
 *   - a comment opens in a window inside the panel, because a comment link would open this same ticket,
 *     where Jira scrolls to the comment and then our panel loads and pushes it out of view.
 */
const SourceChip = ({ source }: { source: SourceRef }) => {
  const { siteUrl, openComment } = useContext(SourcesContext);
  const open = () => {
    if (source.kind === 'comment') openComment(source);
    // Navigation can be refused (for example if the user cancels); there's nothing useful to show then.
    else router.navigate(sourceUrl(source, siteUrl)).catch(() => undefined);
  };
  // Pressable is UI Kit's primitive for custom buttons. Unlike Button (fixed 14px text, 24px tall),
  // it lets the chip use small text and a small icon, so it's about 22px tall and sits lighter under a sentence.
  return (
    <Pressable
      onClick={open}
      backgroundColor="color.background.neutral.subtle"
      paddingInline="space.075"
      paddingBlock="space.025"
      xcss={chipStyle}
    >
      <Inline space="space.050" alignBlock="center">
        <Icon glyph={CHIP_ICON[source.kind]} size="small" label="" color="color.text.subtle" />
        <Text size="small" color="color.text.subtle">
          {sourceLabel(source)}
        </Text>
      </Inline>
    </Pressable>
  );
};

/** The chips for one sentence, leaving out the ticket the panel is on. */
const SourceChips = ({ sources }: { sources: SourceRef[] }) => {
  const { currentKey } = useContext(SourcesContext);
  const shown = sources.filter((ref) => !(ref.kind === 'ticket' && ref.key === currentKey));
  return (
    <>
      {shown.map((ref, index) => (
        <SourceChip key={index} source={ref} />
      ))}
    </>
  );
};

/**
 * One model-written sentence followed by its chips. The row wraps, so the chips
 * sit beside a short sentence and move under a long one.
 */
const SourcedSentence = ({ sentence }: { sentence: StorySentence }) => (
  <Inline space="space.075" rowSpace="space.050" alignBlock="center" shouldWrap>
    <Text>{sentence.text}</Text>
    <SourceChips sources={sentence.sources} />
  </Inline>
);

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
            Close: Esc or Enter closes it, the usual pattern in Atlassian dialogs. */}
        <Button appearance="primary" autoFocus onClick={onClose}>
          Close
        </Button>
      </Inline>
    </ModalFooter>
  </Modal>
);

// ---- The verdict card ----

/** Each verdict's lozenge, card tint and date-line color: green, yellow, red, grey. */
const VERDICT_STYLE: Record<
  Verdict,
  {
    lozenge: LozengeProps['appearance'];
    background:
      | 'color.background.success.subtler'
      | 'color.background.warning.subtler'
      | 'color.background.danger.subtler'
      | 'color.background.neutral';
    text: 'color.text.success' | 'color.text.warning' | 'color.text.danger' | 'color.text.subtle';
  }
> = {
  'On track': { lozenge: 'success', background: 'color.background.success.subtler', text: 'color.text.success' },
  'At risk': { lozenge: 'moved', background: 'color.background.warning.subtler', text: 'color.text.warning' },
  Blocked: { lozenge: 'removed', background: 'color.background.danger.subtler', text: 'color.text.danger' },
  Done: { lozenge: 'default', background: 'color.background.neutral', text: 'color.text.subtle' },
};

/** Shown when the model gave no usable, sourced judgment. */
const NO_JUDGMENT = 'Not enough in the ticket or its pages to judge progress.';

/**
 * The summary that stays visible above the tabs: the verdict, the app's date
 * line (never model text) and the most important reason with its chips.
 * Without a judgment it's grey and says so, but still shows the dates.
 */
const VerdictCard = ({ story }: { story: Story }) => {
  const { progress } = story;
  const style = progress ? VERDICT_STYLE[progress.verdict] : VERDICT_STYLE.Done;
  const line = datesLine(story.dates, story.openBlockers);
  return (
    <Box backgroundColor={style.background} padding="space.150" xcss={cardStyle}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {progress ? (
            <Lozenge appearance={style.lozenge} isBold>
              {progress.verdict}
            </Lozenge>
          ) : null}
          <Text weight="semibold" color={style.text}>
            {line}
          </Text>
        </Inline>
        {progress && progress.reasons.length > 0 ? (
          <SourcedSentence sentence={progress.reasons[0]} />
        ) : progress ? null : (
          <Text color="color.text.subtle">{NO_JUDGMENT}</Text>
        )}
      </Stack>
    </Box>
  );
};

// ---- Progress tab ----

/** One open blocker: a chip for the ticket, its summary and its status. */
const BlockerRow = ({ blocker }: { blocker: TicketLink }) => (
  <Inline space="space.075" rowSpace="space.050" alignBlock="center" shouldWrap>
    <SourceChip source={{ kind: 'ticket', key: blocker.key }} />
    <Text>{blocker.summary}</Text>
    <Lozenge appearance={statusAppearance(blocker.status)}>{blocker.status}</Lozenge>
  </Inline>
);

/** One "Who to ask" row: an initial avatar, the name in bold, what to ask about, and the chips. */
const PersonRow = ({ person }: { person: PersonToAsk }) => (
  <Inline space="space.100" alignBlock="start">
    <Box backgroundColor="color.background.accent.blue.subtler" paddingBlock="space.050" xcss={avatarStyle}>
      <Inline alignInline="center">
        <Text size="small" weight="semibold" color="color.text.accent.blue.bolder">
          {initials(person.name)}
        </Text>
      </Inline>
    </Box>
    <Inline space="space.075" rowSpace="space.050" alignBlock="center" shouldWrap>
      <Text>
        <Strong>{person.name}</Strong> · {person.text}
      </Text>
      <SourceChips sources={person.sources} />
    </Inline>
  </Inline>
);

/** Everything about progress that isn't on the card: other reasons, open blockers and who to ask. */
const ProgressTab = ({ progress, openBlockers }: { progress: Progress | null; openBlockers: TicketLink[] }) => {
  const { currentKey } = useContext(SourcesContext);
  const moreReasons = progress ? progress.reasons.slice(1) : [];
  const people = progress ? progress.whoToAsk : [];
  if (moreReasons.length === 0 && openBlockers.length === 0 && people.length === 0) {
    return <Text color="color.text.subtlest">Nothing more to add to the summary above.</Text>;
  }
  return (
    <Stack space="space.200">
      {moreReasons.length > 0 ? (
        <Stack space="space.100">
          {groupBySources(moreReasons, currentKey).map((sentence, index) => (
            <SourcedSentence key={index} sentence={sentence} />
          ))}
        </Stack>
      ) : null}
      {openBlockers.length > 0 ? (
        <Stack space="space.100">
          <Label>Open blockers</Label>
          {openBlockers.map((blocker) => (
            <BlockerRow key={blocker.key} blocker={blocker} />
          ))}
        </Stack>
      ) : null}
      {people.length > 0 ? (
        <Stack space="space.100">
          <Label>Who to ask</Label>
          {people.map((person, index) => (
            <PersonRow key={index} person={person} />
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
};

// ---- Story tab ----

/** Shown for a section the sources say nothing about. */
const NOTHING_SAID = 'Nothing in the ticket or its pages says this.';

/** The story's three sections, each with a small label and its sourced sentences. */
const StoryTab = ({ story }: { story: Story }) => {
  const { currentKey } = useContext(SourcesContext);
  return (
    <Stack space="space.200">
      {story.sections.map((section) => (
        <Stack key={section.title} space="space.075">
          <Label>{section.title}</Label>
          {section.sentences.length === 0 ? (
            <Text color="color.text.subtlest">{NOTHING_SAID}</Text>
          ) : (
            // Sentences that cite the same sources are shown as one paragraph with the links once.
            groupBySources(section.sentences, currentKey).map((sentence, index) => (
              <SourcedSentence key={index} sentence={sentence} />
            ))
          )}
        </Stack>
      ))}
    </Stack>
  );
};

// ---- Ask tab ----

type AskState = { status: 'idle' } | { status: 'asking' } | { status: 'done'; result: Section<Answer> };

/** The question and its answer. Kept by StoryView, so switching tabs doesn't lose them. */
interface AskModel {
  question: string;
  setQuestion: (question: string) => void;
  state: AskState;
  ask: () => void;
}

/** Holds the Ask tab's state; called in StoryView, which outlives the tab panels. */
function useAsk(): AskModel {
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
  return { question, setQuestion, state, ask };
}

/**
 * A question box. Each question is answered from the same sources as the story
 * and billed, so nothing is sent until Ask is pressed. A new question replaces
 * the previous answer; nothing is saved.
 */
const AskTab = ({ model }: { model: AskModel }) => {
  const { question, setQuestion, state, ask } = model;
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        {/* Compact makes the field 32px tall, the same as the Ask button beside it. */}
        <Textfield
          isCompact
          placeholder="Ask anything about this ticket"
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
        <Box backgroundColor="color.background.neutral" padding="space.150" xcss={cardStyle}>
          {state.result.value.sentences.length === 0 ? (
            <Text color="color.text.subtle">{NO_ANSWER}</Text>
          ) : (
            // The answer as a paragraph, then its sources once at the end.
            <Stack space="space.100">
              <Text>{state.result.value.sentences.join(' ')}</Text>
              <Inline space="space.075" rowSpace="space.050" alignBlock="center" shouldWrap>
                <Text size="small" color="color.text.subtle">
                  Sources:
                </Text>
                <SourceChips sources={state.result.value.sources} />
              </Inline>
            </Stack>
          )}
        </Box>
      ) : null}
    </Stack>
  );
};

// ---- The story view ----

/** The verdict card, the three tabs, any notes, and the footer. */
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
  // The comment shown in the window, or null when the window is closed.
  const [openComment, setOpenComment] = useState<CommentRef | null>(null);
  // Kept here rather than in the Ask tab, so the answer survives switching tabs.
  const askModel = useAsk();
  return (
    <SourcesContext.Provider value={{ siteUrl, currentKey, openComment: setOpenComment }}>
      <Stack space="space.200">
        <ModalTransition>
          {openComment ? (
            <CommentWindow comment={openComment} siteUrl={siteUrl} onClose={() => setOpenComment(null)} />
          ) : null}
        </ModalTransition>
        <VerdictCard story={story} />
        <Tabs id="ticket-story-tabs">
          <TabList>
            <Tab>Progress</Tab>
            <Tab>Story</Tab>
            <Tab>Ask</Tab>
          </TabList>
          {/* Each panel gets a little space above, so its content doesn't touch the tab line. */}
          <TabPanel>
            <Box paddingBlockStart="space.150" xcss={tabPanelStyle}>
              <ProgressTab progress={story.progress} openBlockers={story.openBlockers} />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.150" xcss={tabPanelStyle}>
              <StoryTab story={story} />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.150" xcss={tabPanelStyle}>
              <AskTab model={askModel} />
            </Box>
          </TabPanel>
        </Tabs>
        {[...story.notes, ...cacheNotes].map((note, index) => (
          <Text key={`note-${index}`} size="small" color="color.text.subtlest">
            Note: {note}
          </Text>
        ))}
        {/* One quiet line: how fresh the story is, and a small button to write a new one.
            The model, token counts and dropped sentences go to the logs instead (see story/service.ts). */}
        <Inline spread="space-between" alignBlock="center">
          <Text size="small" color="color.text.subtlest">
            Written {writtenAgo(story.generatedAt, new Date())}
          </Text>
          {/* Not called "Refresh": that reads like reloading the page, but this always writes (and bills) a new story. */}
          <Button appearance="subtle" spacing="compact" iconBefore="refresh" onClick={onRewrite}>
            Rewrite
          </Button>
        </Inline>
      </Stack>
    </SourcesContext.Provider>
  );
};

// ---- Loading the story ----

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
    // Takes the verdict card's place, so the panel doesn't jump much when the story arrives.
    // A Spinner's label is only for screen readers, so say what's happening in visible text too.
    return (
      <Box backgroundColor="color.background.neutral" padding="space.150" xcss={cardStyle}>
        <Inline space="space.100" alignBlock="center">
          <Spinner label="Loading the story" />
          <Text color="color.text.subtle">Loading the story. Writing a new one takes a few seconds.</Text>
        </Inline>
      </Box>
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

// ---- Render errors ----

/**
 * Catches an error thrown while drawing the story (for example a saved story
 * in an unexpected shape) and shows it, instead of leaving the panel blank.
 * Error boundaries must be class components: React has no hook for this.
 */
class RenderErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <SectionMessage appearance="error" title="Couldn't show the story">
          <Text>{this.state.error.message}</Text>
        </SectionMessage>
      );
    }
    return this.props.children;
  }
}

// ---- The panel ----

/**
 * The panel is the story: the verdict card and the Progress, Story and Ask
 * tabs, with source chips. (Jira already shows the raw ticket data on the same
 * page, and the chips lead to the rest.)
 */
const App = () => {
  // siteUrl builds the links to tickets and comments (resolvers don't know it);
  // the issue key lets chips to the ticket the reader is already on be hidden.
  const context = useProductContext();
  if (!context) return <Spinner label="Loading" />;
  const currentKey: unknown = context.extension?.issue?.key;
  return (
    <RenderErrorBoundary>
      <StoryPanel siteUrl={context.siteUrl} currentKey={typeof currentKey === 'string' ? currentKey : ''} />
    </RenderErrorBoundary>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
