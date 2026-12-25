/** How a failed request to GitHub is classified. */

/** A request GitHub refused for a rate limit that is not going to be waited for again. */
export class RateLimitError extends Error {
  readonly status: number;
  readonly code = 'github.rate-limit';

  constructor(status: number, resetsAt: number) {
    super(`GitHub rate limit exceeded; it resets at ${new Date(resetsAt).toISOString()}.`);
    this.name = 'RateLimitError';
    this.status = status;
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
