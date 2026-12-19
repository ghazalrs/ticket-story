import Resolver from '@forge/resolver';

// Resolvers are backend functions the panel calls with `invoke` from @forge/bridge.
const resolver = new Resolver();

resolver.define('getText', () => {
  return 'Hello, world!';
});

export const handler = resolver.getDefinitions();
