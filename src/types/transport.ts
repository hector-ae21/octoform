/** Types for how requests reach GitHub. */

/** Limits of the request transport, and the clock, sleep and randomness behind its waits. */
export interface ResilienceOptions {
  /** Current time in milliseconds since the epoch. */
  now: () => number;
  /** Resolves once this many milliseconds have passed. */
  sleep: (milliseconds: number) => Promise<void>;
  /** A number from `0` up to, but not including, `1`, which spreads backoff delays. */
  random: () => number;
  /** Receives one line each time a rate limit starts a wait. */
  announce: (message: string) => void;
  /** The longest single wait, in milliseconds. A longer one is not waited for. */
  maxWaitMs: number;
  /** Times a read is sent again after a network failure or a server error. */
  failureRetries: number;
  /** Times any request is sent again after GitHub refused it for a rate limit. */
  rateLimitRetries: number;
}

/** What a caller may change about the client it asks for. */
export interface ClientOptions {
  /** Told each time the client waits for a rate limit. Printed on stderr by default. */
  announce?: (message: string) => void;
}
