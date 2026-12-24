import { setTimeout as sleep } from 'node:timers/promises';

const TIMEOUT_MS = 30_000;

/**
 * Reads a URL into a Buffer, retrying transient failures.
 *
 * A network error, a timeout, HTTP 408, 429 and 5xx are retried with a delay
 * that doubles after each attempt. Any other unsuccessful status fails at once.
 * Each attempt is limited to 30 seconds. The error names the URL, the last
 * status or network cause and the number of attempts made.
 */
export async function download(url, { attempts = 5, delay = 1000, fetch = globalThis.fetch } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    let failure;
    let retryable = true;
    try {
      const response = await fetch(url, {
        headers: { 'user-agent': 'octoform-scripts' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      failure = `HTTP ${response.status}`;
      retryable = response.status === 408 || response.status === 429 || response.status >= 500;
    } catch (error) {
      failure = error.cause?.code ?? error.message;
    }
    if (!retryable || attempt >= attempts) {
      throw new Error(`Could not read ${url}: ${failure} after ${attempt} attempt(s)`);
    }
    await sleep(delay * 2 ** (attempt - 1));
  }
}
