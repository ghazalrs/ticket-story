// Types shared by the backend and the panel.

/**
 * A result that loaded, or a note that it couldn't. Resolvers return this so
 * the panel can show an error message instead of failing.
 */
export type Section<T> = { ok: true; value: T } | { ok: false; error: string };
