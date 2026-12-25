/** Asking GitHub each question once while several plans are computed. */

import type { Octokit } from '@octokit/rest';

/** The part of the hooks of a client that wraps every request. */
interface RequestHooks {
  wrap(
    name: 'request',
    hook: (
      request: (options: never) => unknown,
      options: Record<string, unknown>,
    ) => Promise<unknown>,
  ): void;
  remove(name: 'request', hook: unknown): void;
}

/** Whether a request only reads: a `GET`, or a GraphQL query. */
function reads(options: Record<string, unknown>): boolean {
  if (options.method === 'GET') return true;
  const query = options.query;
  return String(options.url).endsWith('/graphql') && !/^\s*mutation\b/.test(String(query));
}

/**
 * Remember what every read of a client answers, failures included, and answer
 * the same read from memory.
 *
 * @param octokit - The client, which is changed until the returned function is called.
 * @returns What makes the client ask GitHub again.
 */
export function rememberReads(octokit: Octokit): () => void {
  const answers = new Map<string, Promise<{ data: unknown }>>();
  const remember = async (
    request: (options: never) => unknown,
    options: Record<string, unknown>,
  ): Promise<unknown> => {
    const send = async (): Promise<{ data: unknown }> =>
      (await request(options as never)) as { data: unknown };
    if (!reads(options)) return send();
    const { request: _transport, ...asked } = options;
    const key = JSON.stringify(asked);
    const held = answers.get(key) ?? send();
    answers.set(key, held);
    const answer = await held;
    return { ...answer, data: structuredClone(answer.data) };
  };
  const hooks = octokit.hook as unknown as RequestHooks;
  hooks.wrap('request', remember);
  return () => hooks.remove('request', remember);
}
