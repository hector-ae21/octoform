/** The REST transport: the client, its credential, its rate limit and its pagination. */

import { Octokit } from '@octokit/rest';
import { isUserlessTokenRefusal } from './errors.js';
import { refuseRedirectedPaths } from './request-path.js';
import { authenticatedLogin, rememberLogin } from './identity.js';
import { applyResilience } from './resilience.js';
import type {
  ClientOptions,
  ErrorCode,
  RateLimitStatus,
  TokenCheck,
  TokenProvider,
} from '../types/index.js';

/**
 * The GitHub REST API version octoform sends with every REST request, the one
 * its audited API register describes.
 */
export const REST_API_VERSION = '2026-03-10';

/** Authentication or token-scope error that can be corrected by the operator. */
export class AuthError extends Error {
  constructor(
    message: string,
    readonly code: ErrorCode = 'auth.rejected',
  ) {
    super(message);
  }
}

/** Create an authenticated GitHub client from `GITHUB_TOKEN` or `GH_TOKEN`. */
/**
 * Resolves in order: a token or {@link TokenProvider} passed explicitly,
 * `GITHUB_TOKEN`, then `GH_TOKEN`. Nothing else is searched — not shell
 * history, not a git credential store, not an unrelated environment
 * variable — so where the token came from is always one of these three
 * places, never a guess.
 *
 * Its requests wait out short rate limits, and reads are sent again after a
 * network failure or a server error. A mutation that may have been executed is
 * never sent twice.
 *
 * A request whose path would resolve to another one, as with a name that is
 * `..`, is refused without being sent.
 *
 * Whitespace around the token is dropped. A token that still holds whitespace
 * or a control character is refused without being shown, since the error for
 * an invalid header quotes its value.
 */
export function createClient(token?: string | TokenProvider, options: ClientOptions = {}): Octokit {
  const supplied = typeof token === 'function' ? token() : token;
  const resolved = (supplied ?? process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN)?.trim();
  if (!resolved) {
    throw new AuthError(
      'No token found. Pass one explicitly, or set GITHUB_TOKEN or GH_TOKEN, to a token with ' +
        '"repo" and, for organization custom properties and rulesets, "admin:org".',
      'auth.missing',
    );
  }
  if (/[\s\p{Cc}]/u.test(resolved)) {
    throw new AuthError(
      'The token holds a space, a line break or a control character, so it was not used. ' +
        'Check how the token was set.',
    );
  }
  const octokit = new Octokit({
    auth: resolved,
    userAgent: 'octoform',
    log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
  });
  octokit.hook.before('request', (options) => {
    if (!options.url.endsWith('/graphql')) {
      options.headers['x-github-api-version'] = REST_API_VERSION;
    }
  });
  applyResilience(octokit, options);
  refuseRedirectedPaths(octokit);
  return octokit;
}

/**
 * The classic scopes each one includes, following the hierarchy GitHub
 * documents. GitHub lists only the broadest scope a token was given.
 */
const IMPLIED_SCOPES: Readonly<Record<string, readonly string[]>> = {
  'admin:org': ['write:org', 'read:org'],
  'write:org': ['read:org'],
  repo: ['public_repo', 'repo:status', 'repo_deployment', 'repo:invite', 'security_events'],
  'admin:repo_hook': ['write:repo_hook', 'read:repo_hook'],
  'write:repo_hook': ['read:repo_hook'],
};

/**
 * Fail early and legibly on a missing scope, and return the core rate-limit
 * budget this same response already carried.
 *
 * Without the scope check, the first call that needs `admin:org` returns a
 * bare 403 whose message says nothing about which scope is missing, which is
 * the single most common way to get stuck when setting this up. The rate
 * limit is read from this request's own headers rather than a dedicated one:
 * every authenticated GitHub response carries it for free, so a second
 * request to ask the same question would only spend more of the budget it is
 * trying to report on.
 *
 * A token of an app installation has no classic scopes, so it passes when
 * GitHub names the bot account it acts as.
 *
 * @throws When the token has no user and no bot account can be named for it.
 */
export async function requireScopes(octokit: Octokit, needed: string[]): Promise<RateLimitStatus> {
  return (await checkToken(octokit, needed)).rateLimit;
}

/**
 * {@link requireScopes}, also returning the login the same request named, so
 * that a caller which needs both does not ask twice.
 */
export async function checkToken(octokit: Octokit, needed: string[]): Promise<TokenCheck> {
  let res;
  try {
    res = await octokit.request('GET /user');
  } catch (error) {
    if (!isUserlessTokenRefusal(error)) throw error;
    const login = await authenticatedLogin(octokit);
    if (login === undefined) throw error;
    const { response } = error as { response?: { headers?: Record<string, unknown> } };
    return { login, rateLimit: rateLimitFromHeaders(response?.headers ?? {}) };
  }
  const header = res.headers['x-oauth-scopes'];

  if (typeof header === 'string') {
    const granted = header
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const held = new Set(granted.flatMap((scope) => [scope, ...(IMPLIED_SCOPES[scope] ?? [])]));
    const missing = needed.filter((scope) => !held.has(scope));
    if (missing.length > 0) {
      throw new AuthError(
        `Token is missing the ${missing.join(', ')} scope(s). ` +
          `Run: gh auth refresh -h github.com -s ${missing.join(',')}`,
        'auth.scope',
      );
    }
  }

  const login = (res.data as { login?: string } | undefined)?.login;
  if (login !== undefined) rememberLogin(octokit, login);
  return {
    ...(login === undefined ? {} : { login }),
    rateLimit: rateLimitFromHeaders(res.headers),
  };
}

function rateLimitFromHeaders(headers: Record<string, unknown>): RateLimitStatus {
  const asNumber = (value: unknown): number | undefined => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  return {
    remaining: asNumber(headers['x-ratelimit-remaining']),
    limit: asNumber(headers['x-ratelimit-limit']),
    reset: asNumber(headers['x-ratelimit-reset']),
  };
}

/**
 * A one-line warning when the core rate-limit budget is low enough to
 * threaten the rest of the run, or `undefined` when there is nothing to say.
 *
 * A run against several owners can spend its budget on the first few and fail
 * partway through the rest with a bare `403`; surfacing the remaining budget
 * up front, while there is still time to wait for the reset or narrow the
 * selection, is more useful than discovering it from a failure later.
 */
export function rateLimitWarning(status: RateLimitStatus): string | undefined {
  if (status.remaining === undefined || !status.limit) return undefined;
  if (status.remaining > status.limit * 0.1) return undefined;

  const resetAt =
    status.reset !== undefined ? new Date(status.reset * 1000).toISOString() : 'an unknown time';
  return `only ${status.remaining}/${status.limit} API requests remain; resets at ${resetAt}`;
}

/**
 * Every page of a listing. A page without the list it should carry raises,
 * so that it is never read as an empty one.
 */
export async function paginateAll(
  octokit: Octokit,
  route: string,
  parameters: Record<string, unknown>,
): Promise<unknown[]> {
  /** The typed overloads need a literal route, which a shared helper does not have. */
  const paginate = octokit.paginate as unknown as (
    route: string,
    parameters: Record<string, unknown>,
    map: (response: { data: unknown }) => unknown[],
  ) => Promise<unknown[]>;
  return await paginate(route, { per_page: 100, ...parameters }, (response) => {
    if (!Array.isArray(response.data)) throw new Error(`${route} answered without its list`);
    return response.data as unknown[];
  });
}
