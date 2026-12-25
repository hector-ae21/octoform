/**
 * Which requests are sent again, and how long to wait first.
 *
 * A read can be repeated after any passing failure, and one whose answer still
 * has no body after the last repetition fails. A mutation is repeated only
 * when GitHub refused it for a rate limit, which means it was not executed:
 * after a network failure, a timeout or a server error it may have taken
 * effect, so it is never sent twice.
 *
 * Once GitHub says the primary limit is spent until later than a run waits,
 * nothing more is sent before it resets: every request is refused here. The
 * same happens for good once GitHub answers 401 to a token it had accepted.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { Octokit } from '@octokit/rest';
import { MissingBodyError, RateLimitError, TokenRefusedError, errorStatus } from './errors.js';
import type { StoppedError } from './errors.js';
import type { ResilienceOptions } from '../types/index.js';
import { redact } from '../secrets/redaction.js';

const DEFAULTS: ResilienceOptions = {
  now: () => Date.now(),
  sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  random: () => Math.random(),
  announce: (message) => console.error(redact(message)),
  maxWaitMs: 60_000,
  failureRetries: 3,
  rateLimitRetries: 2,
};

/**
 * Statuses of a server or network failure, or of a request GitHub gave up on.
 * A request that got no answer carries `500`.
 */
const SERVER_FAILURES: ReadonlySet<number> = new Set([408, 500, 502, 503, 504]);

/** The wait GitHub documents for a rate limit that says nothing about when it ends. */
const UNSTATED_WAIT_MS = 60_000;

/** A limit ending this close to one already being waited for is the same limit. */
const SAME_LIMIT_MS = 1_000;

/** Per client, the refusal its requests get while nothing is being sent. */
const stopped = new WeakMap<Octokit, () => StoppedError | undefined>();

/** What the requests of some watched work have met. */
interface Met {
  refusal?: StoppedError;
  /** A rate limit that was not waited for and stops nothing that follows. */
  passing?: RateLimitError;
}

/** The work {@link withinLimit} or {@link withinEveryLimit} is watching. */
const watched = new AsyncLocalStorage<Met>();

/**
 * The refusal every request of a client gets without being sent, or nothing
 * while its requests are still sent.
 */
export function stoppedRequests(octokit: Octokit): StoppedError | undefined {
  return stopped.get(octokit)?.();
}

/** {@link stoppedRequests}, only when it is the token that GitHub no longer accepts. */
export function refusedToken(octokit: Octokit): TokenRefusedError | undefined {
  const refusal = stoppedRequests(octokit);
  return refusal instanceof TokenRefusedError ? refusal : undefined;
}

/**
 * Count an earlier failure against the work {@link withinLimit} is watching,
 * for a caller that shares one answer among several pieces of work.
 */
export function metSpentLimit(failure: unknown): void {
  const seen = watched.getStore();
  if (seen && (failure instanceof RateLimitError || failure instanceof TokenRefusedError)) {
    seen.refusal = failure;
  }
}

/** Tell the watch around this one, if any, what this one met. */
function handOn({ refusal, passing }: Met): void {
  const outer = watched.getStore();
  if (!outer) return;
  if (refusal) outer.refusal = refusal;
  if (passing) outer.passing = passing;
}

/**
 * Run some reading, and reject when any request made for it met a spent primary
 * limit or a token no longer accepted, even if whoever sent it took the failure
 * for an unreadable value.
 *
 * @throws StoppedError when a request of the work met one.
 */
export async function withinLimit<T>(work: () => Promise<T>): Promise<T> {
  const seen: Met = {};
  try {
    return await watched.run(seen, work);
  } finally {
    handOn(seen);
    if (seen.refusal) throw seen.refusal;
  }
}

/**
 * {@link withinLimit}, rejecting too when a request of the work was refused for
 * a rate limit that was not waited for, even one that stops no later request.
 *
 * @throws StoppedError when a request of the work met one.
 */
export async function withinEveryLimit<T>(work: () => Promise<T>): Promise<T> {
  const seen: Met = {};
  try {
    return await watched.run(seen, work);
  } finally {
    handOn(seen);
    const met = seen.refusal ?? seen.passing;
    if (met) throw met;
  }
}

/**
 * Make every request of a client, REST and GraphQL alike, wait out rate limits
 * and repeat what is safe to repeat.
 *
 * Requests of the same client share the wait: while one is held by a rate
 * limit, none of the others is sent.
 *
 * @param octokit - The client to wrap.
 * @param overrides - Limits, clock, sleep and randomness to use instead of the defaults.
 */
export function applyResilience(
  octokit: Octokit,
  overrides: Partial<ResilienceOptions> = {},
): void {
  const settings: ResilienceOptions = { ...DEFAULTS, ...overrides };
  let notBefore = 0;
  let spent: { status: number; until: number } | undefined;
  /** What has happened with the token of this client. */
  const token = { accepted: false, refused: false, wrote: false };

  const refusalWhileStopped = (): StoppedError | undefined => {
    if (token.refused) return new TokenRefusedError(false, token.wrote);
    return spent && settings.now() < spent.until
      ? new RateLimitError(spent.status, spent.until)
      : undefined;
  };
  stopped.set(octokit, refusalWhileStopped);

  const note = (refusal: StoppedError): StoppedError => {
    const seen = watched.getStore();
    if (seen) seen.refusal = refusal;
    return refusal;
  };

  const waitForTurn = async (): Promise<void> => {
    let waitedFor = 0;
    while (notBefore > waitedFor && notBefore > settings.now()) {
      waitedFor = notBefore;
      await settings.sleep(notBefore - settings.now());
    }
  };

  const holdRequests = (milliseconds: number): void => {
    const now = settings.now();
    const until = now + milliseconds;
    if (milliseconds > 0 && (notBefore <= now || until > notBefore + SAME_LIMIT_MS)) {
      settings.announce(
        `GitHub rate limit reached; waiting ${Math.ceil(milliseconds / 1000)} s, ` +
          `until ${new Date(until).toISOString()}.`,
      );
    }
    notBefore = Math.max(notBefore, until);
  };

  octokit.hook.wrap('request', async (request, options) => {
    const read = isRead(options);
    let failures = 0;
    let refusals = 0;

    for (;;) {
      await waitForTurn();
      const refused = refusalWhileStopped();
      if (refused) throw note(refused);
      token.wrote ||= !read;
      let status: number;
      let headers: ResponseHeaders;
      try {
        const response = await request(options);
        token.accepted = true;
        if (read && options.method !== 'HEAD' && isCutShort(response)) {
          if (failures >= settings.failureRetries) {
            throw new MissingBodyError(options.method, options.url);
          }
          await settings.sleep(backoff(failures, settings));
          failures += 1;
          continue;
        }
        if (!isGraphqlRateLimit(options.url, response.data)) return response;
        status = 429;
        headers = response.headers;
      } catch (error) {
        if (token.accepted && errorStatus(error) === 401) {
          token.refused = true;
          throw note(new TokenRefusedError(true, token.wrote));
        }
        if (!isRateLimit(error)) {
          const delay =
            read && failures < settings.failureRetries
              ? failureDelay(error, failures, settings)
              : undefined;
          if (delay === undefined) throw error;
          failures += 1;
          await settings.sleep(delay);
          continue;
        }
        status = errorStatus(error) as number;
        headers = responseHeaders(error);
      }

      const wait = rateLimitWait(headers, settings.now());
      if (wait > settings.maxWaitMs || refusals >= settings.rateLimitRetries) {
        const until = settings.now() + wait;
        const refusal = new RateLimitError(status, until);
        if (wait > settings.maxWaitMs && String(headers['x-ratelimit-remaining']) === '0') {
          spent = { status, until };
          throw note(refusal);
        }
        const seen = watched.getStore();
        if (seen) seen.passing = refusal;
        throw refusal;
      }
      refusals += 1;
      holdRequests(wait);
    }
  });
}

type ResponseHeaders = Record<string, string | number | undefined>;

/** Whether repeating a request cannot change anything: `GET`, `HEAD` or a GraphQL query. */
function isRead(options: { method: string; url: string; query?: unknown }): boolean {
  if (options.method === 'GET' || options.method === 'HEAD') return true;
  if (!options.url.endsWith('/graphql') || typeof options.query !== 'string') return false;
  const document = options.query.replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\])*"|#[^\n]*/g, ' ');
  return /^\s*(?:query\b|\{)/.test(document) && !/\b(?:mutation|subscription)\b/.test(document);
}

/**
 * Whether an answer lost its body on the way: a `200` announcing JSON with
 * nothing in it, which is what a connection dropped mid answer leaves.
 */
function isCutShort(response: {
  status: number;
  headers: ResponseHeaders;
  data: unknown;
}): boolean {
  return (
    response.status === 200 &&
    response.data === '' &&
    String(response.headers['content-type']).includes('json')
  );
}

function backoff(failures: number, settings: ResilienceOptions): number {
  return 1000 * 2 ** failures * (0.5 + settings.random() / 2);
}

function responseHeaders(error: unknown): ResponseHeaders {
  return (error as { response?: { headers?: ResponseHeaders } }).response?.headers ?? {};
}

/**
 * Whether GitHub refused a request for a rate limit. A `403` without any sign
 * of one is a missing permission.
 */
function isRateLimit(error: unknown): boolean {
  const status = errorStatus(error);
  if (status === 429) return true;
  if (status !== 403) return false;
  const headers = responseHeaders(error);
  return (
    headers['retry-after'] !== undefined ||
    String(headers['x-ratelimit-remaining']) === '0' ||
    /secondary rate limit|abuse detection/i.test((error as Error).message)
  );
}

/**
 * Whether a GraphQL answer, which arrives as `200`, is a rate limit that left
 * nothing done. One that carries any result is not, since repeating a mutation
 * that partly ran would not be safe.
 */
function isGraphqlRateLimit(url: string, body: unknown): boolean {
  if (!url.endsWith('/graphql')) return false;
  const { data, errors } = (body ?? {}) as { data?: unknown; errors?: unknown };
  return (
    Array.isArray(errors) &&
    errors.some((error) => (error as { type?: unknown }).type === 'RATE_LIMITED') &&
    Object.values(data ?? {}).every((value) => value === null)
  );
}

/** Milliseconds a `retry-after` header asks for, when it carries a number or a date. */
function retryAfter(headers: ResponseHeaders, now: number): number | undefined {
  const header = headers['retry-after'];
  if (header === undefined) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(String(header));
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/**
 * The wait GitHub documents: what `retry-after` asks, otherwise until the reset
 * when the budget is exhausted, otherwise one minute. The reset sent with a
 * budget that is not exhausted says nothing about a secondary limit.
 */
function rateLimitWait(headers: ResponseHeaders, now: number): number {
  const asked = retryAfter(headers, now);
  if (asked !== undefined) return asked;
  const reset = Number(headers['x-ratelimit-reset']);
  return String(headers['x-ratelimit-remaining']) === '0' && Number.isFinite(reset)
    ? Math.max(0, reset * 1000 - now)
    : UNSTATED_WAIT_MS;
}

/**
 * How long to wait before repeating a failed read, or `undefined` when it is
 * not to be repeated: the failure is not a passing one, the request was
 * aborted, or GitHub asks for a longer wait than the limit.
 */
function failureDelay(
  error: unknown,
  failures: number,
  settings: ResilienceOptions,
): number | undefined {
  const status = errorStatus(error);
  if (status === undefined || !SERVER_FAILURES.has(status)) return undefined;
  if ((error as Error).name === 'AbortError') return undefined;
  const delay = Math.max(
    backoff(failures, settings),
    retryAfter(responseHeaders(error), settings.now()) ?? 0,
  );
  return delay > settings.maxWaitMs ? undefined : delay;
}
