import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Text } from '@forge/react';
import { invoke } from '@forge/bridge';

// The Ticket Story panel shown on each Jira ticket.
const App = () => {
  const [data, setData] = useState<string | null>(null);

  useEffect(() => {
    // Without the metadata option, invoke resolves to the resolver's return value.
    invoke<string>('getText').then((text) => setData(text as string));
  }, []);

  return (
    <>
      <Text>Ticket Story</Text>
      <Text>{data ?? 'Loading...'}</Text>
    </>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
