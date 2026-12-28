/**
 * Refusing a request whose path is not the one written. A URL resolves a `.` or
 * `..` segment, written plainly or as `%2e`, so a name such as `..` would send
 * the request to another resource.
 */

import type { Octokit } from '@octokit/rest';
import { external } from '../report/format.js';
import { RequestPathError } from './errors.js';

type EndpointOptions = Parameters<Octokit['request']['endpoint']['parse']>[0];

/** A segment that a URL resolves instead of sending. */
const DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i;

/** The path of an absolute URL as written, without its query and fragment. */
const writtenPath = (url: string): string =>
  url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '').replace(/\?.*$/s, '');

/**
 * Make a client refuse, before anything is sent, every request whose resolved
 * path differs from the written one.
 *
 * Register it after the other hooks, so that a refused request is neither
 * repeated nor counted against them.
 *
 * @param octokit - The client to guard.
 */
export function refuseRedirectedPaths(octokit: Octokit): void {
  octokit.hook.wrap('request', async (request, options) => {
    const { url } = octokit.request.endpoint.parse(options as EndpointOptions);
    if (writtenPath(url) !== new URL(url).pathname) {
      const held = options as unknown as Record<string, unknown>;
      const names = [...options.url.matchAll(/\{\+?([a-z_]+)\}/gi)]
        .map(([, name]) => name as string)
        .filter((name) => DOT_SEGMENT.test(String(held[name])));
      throw new RequestPathError(external(`${options.method} ${writtenPath(options.url)}`), names);
    }
    return await request(options);
  });
}
