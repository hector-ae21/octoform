/** How a failed request to GitHub is classified. */

/**
 * A request after which, for the rest of the work, GitHub is not asked anything
 * more: what follows is refused without being sent.
 */
export abstract class StoppedError extends Error {
  abstract readonly code: 'github.rate-limit' | 'auth.rejected';

  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** A request GitHub refused for a rate limit that is not going to be waited for again. */
export class RateLimitError extends StoppedError {
  readonly code = 'github.rate-limit';

  constructor(status: number, resetsAt: number) {
    super(`GitHub rate limit exceeded; it resets at ${new Date(resetsAt).toISOString()}.`, status);
    this.name = 'RateLimitError';
  }
}

/** GitHub stopped accepting a token it had accepted earlier in the run. */
export class TokenRefusedError extends StoppedError {
  readonly code = 'auth.rejected';

  /**
   * @param sent - Whether this request reached GitHub and was answered 401.
   * @param wrote - Whether a request that writes had been sent with the token.
   */
  constructor(
    sent: boolean,
    readonly wrote: boolean,
  ) {
    super(
      sent
        ? 'GitHub stopped accepting the token during the run, so nothing more is sent.'
        : 'Not attempted: GitHub stopped accepting the token during the run.',
      401,
    );
    this.name = 'TokenRefusedError';
  }
}

/**
 * A read whose answer kept arriving without its body. It carries `500`, as a
 * request that got no answer does.
 */
export class MissingBodyError extends Error {
  readonly status = 500;

  /** @param url - The route or the address requested; only its path is named. */
  constructor(method: string, url: string) {
    const route = url.replace(/^https?:\/\/[^/]+|\?.*$/g, '');
    super(`GitHub answered ${method} ${route} without a body.`);
    this.name = 'MissingBodyError';
  }
}

/**
 * A request whose path would resolve to another one, such as one with a `..`
 * segment. It was not sent.
 */
export class RequestPathError extends Error {
  /**
   * @param route - The method and the route as written, safe to print.
   * @param parameters - The parameters of the route that hold a dot segment.
   */
  constructor(route: string, parameters: readonly string[]) {
    const which = parameters.map((name) => `"${name}"`).join(' and ');
    const held = which === '' ? 'a part of its path is' : `${which} is`;
    super(
      `Not sent: ${route} would reach another address, because ${held} "." or "..". ` +
        'Check the name in the setting or argument this comes from.',
    );
    this.name = 'RequestPathError';
  }
}

/**
 * The HTTP status of a thrown Octokit error, or `undefined` for anything that
 * is not one — a network failure, for instance, has no status to classify by
 * and must not be mistaken for a `404`.
 *
 * Centralized so every capability probe classifies an error the same way,
 * rather than each repeating its own `(error as { status?: number }).status`
 * cast.
 */
export function errorStatus(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/**
 * Whether GitHub refused because no user is behind the token, as with one
 * issued to an app installation. Any other refusal is a real failure.
 */
export function isUserlessTokenRefusal(error: unknown): boolean {
  return (
    errorStatus(error) === 403 &&
    /resource not accessible by integration/i.test(errorMessage(error))
  );
}

/** GitHub's own error message, when the response body carried one. */
export function errorMessage(error: unknown): string {
  const typed = error as { message?: unknown; response?: { data?: { message?: unknown } } } | null;
  const fromBody = typed?.response?.data?.message;
  if (typeof fromBody === 'string') return fromBody;
  return typeof typed?.message === 'string' ? typed.message : '';
}
