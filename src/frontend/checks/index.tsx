// "Ticket Story checks": a Jira admin page with one button per platform probe.
// It exists to answer, on the real site, "does this platform feature work for
// our app?" (Phase 1 access checks). Results are shown as plain text so they
// can be pasted into specs/platform-access.md.
//
// Only UI Kit components from @forge/react are used; plain HTML tags would not render.

import React, { useState } from 'react';
import ForgeReconciler, {
  Button,
  Heading,
  Inline,
  Label,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';

/** Each probe's state on the page: not run, running, or a JSON result. */
type ProbeState = { status: 'idle' } | { status: 'running' } | { status: 'done'; result: string };

/** Shows a probe's result one line at a time (Text joins line breaks). */
const ProbeResult = ({ state }: { state: ProbeState }) => {
  if (state.status === 'idle') return null;
  if (state.status === 'running') return <Spinner label="Running" />;
  return (
    <Stack space="space.050">
      {state.result.split('\n').map((line, index) => (
        <Text key={index}>{line}</Text>
      ))}
    </Stack>
  );
};

/** Calls a resolver and turns its result (or a thrown error) into readable JSON. */
async function runProbe(name: string, payload: Record<string, unknown> = {}): Promise<string> {
  try {
    const result: unknown = await invoke(name, payload);
    return JSON.stringify(result, null, 2);
  } catch (error) {
    return `invoke failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

const App = () => {
  const [issueKey, setIssueKey] = useState('WHD-1');
  const [graph, setGraph] = useState<ProbeState>({ status: 'idle' });
  const [llm, setLlm] = useState<ProbeState>({ status: 'idle' });

  const checkGraph = async () => {
    setGraph({ status: 'running' });
    setGraph({ status: 'done', result: await runProbe('checkTeamworkGraph', { issueKey }) });
  };

  const checkLlm = async () => {
    setLlm({ status: 'running' });
    setLlm({ status: 'done', result: await runProbe('checkLlm') });
  };

  return (
    <Stack space="space.300">
      <Text>Each button runs one platform check as you. Results are shown below it.</Text>

      <Stack space="space.100">
        <Heading size="small">1. Teamwork Graph</Heading>
        <Text>Asks the graph for the ticket's goals, parent, children and blockers.</Text>
        <Label labelFor="issue-key">Ticket key</Label>
        <Inline space="space.100" alignBlock="center">
          <Textfield id="issue-key" value={issueKey} onChange={(event) => setIssueKey(event.target.value)} />
          <Button onClick={checkGraph} isDisabled={graph.status === 'running'}>
            Run Teamwork Graph check
          </Button>
        </Inline>
        <ProbeResult state={graph} />
      </Stack>

      <Stack space="space.100">
        <Heading size="small">2. Forge LLMs</Heading>
        <SectionMessage appearance="warning">
          <Text>Each press sends one short request to the cheapest Haiku model. It is billed to the Developer Space (a small fraction of a cent).</Text>
        </SectionMessage>
        <Inline>
          <Button onClick={checkLlm} isDisabled={llm.status === 'running'}>
            Run Forge LLMs check
          </Button>
        </Inline>
        <ProbeResult state={llm} />
      </Stack>

      <Stack space="space.100">
        <Heading size="small">3. Rovo</Heading>
        <Text>Open Rovo chat, pick the Ticket Story agent, and ask: "What is WHD-1 about, and why do we retry only 3 times?"</Text>
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
