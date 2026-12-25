import { setTimeout as sleep } from 'node:timers/promises';

const API = 'https://api.github.com';
const ATTEMPTS = 4;

/**
 * A client that sends one request at a time and waits as long as GitHub asks
 * when a rate limit is reached. A dropped connection is retried, which every write of
 * the suite tolerates, and so is a server error on a read.
 *
 * `read` answers `{ status, body }` with every page joined, whatever the status.
 * `write` throws on an unsuccessful status, except the ones listed as accepted.
 */
export function createGitHub(token, { fetch = globalThis.fetch, wait = sleep } = {}) {
  let queue = Promise.resolve();

  const inTurn = (task) => {
    const next = queue.then(task);
    queue = next.catch(() => undefined);
    return next;
  };

  const send = async (method, url, body) => {
    for (let attempt = 1; ; attempt += 1) {
      let response;
      try {
        response = await fetch(url, {
          method,
          redirect: 'manual',
          headers: {
            authorization: `Bearer ${token}`,
            accept: 'application/vnd.github+json',
            'x-github-api-version': '2026-03-10',
            'user-agent': 'octoform-live-test',
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(30_000),
        });
      } catch (error) {
        if (attempt >= ATTEMPTS) throw error;
        await wait(1000 * 2 ** (attempt - 1));
        continue;
      }
      const pause = pauseFor(response, method, attempt);
      if (pause === undefined || attempt >= ATTEMPTS) return response;
      await wait(pause);
    }
  };

  const parse = async (response) => {
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return { message: text.slice(0, 200) };
    }
  };

  const read = async (path) => {
    let url = `${API}${path}${path.includes('?') ? '&' : '?'}per_page=100`;
    let body;
    let status = 200;
    while (url) {
      const response = await send('GET', url);
      status = response.status;
      const page = await parse(response);
      if (!response.ok) return { status, body: page };
      body = joined(body, page);
      url = /<([^>]+)>; rel="next"/.exec(response.headers.get('link') ?? '')?.[1];
    }
    return { status, body };
  };

  const write = async (method, path, body, accepted = []) => {
    const response = await send(method, `${API}${path}`, body);
    const answer = await parse(response);
    if (!response.ok && !accepted.includes(response.status)) {
      throw new Error(`${method} ${path}: HTTP ${response.status} ${answer?.message ?? ''}`.trim());
    }
    return { status: response.status, body: answer };
  };

  return {
    read: (path) => inTurn(() => read(path)),
    write: (method, path, body, accepted) => inTurn(() => write(method, path, body, accepted)),
  };
}

/** How long to wait before sending again, or `undefined` when the answer stands. */
function pauseFor(response, method, attempt) {
  const limited = response.status === 403 || response.status === 429;
  const after = response.headers.get('retry-after');
  if (limited && after !== null) return Number(after) * 1000;
  if (limited && response.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
    return Math.max(reset - Date.now(), 0) + 1000;
  }
  if (response.status === 429) return 60_000;
  if (method === 'GET' && response.status >= 500) return 1000 * 2 ** (attempt - 1);
  return undefined;
}

/** Join two pages of a list, whether GitHub sends it bare or inside an object. */
function joined(held, page) {
  if (held === undefined) return page;
  if (Array.isArray(held)) return [...held, ...page];
  const key = Object.keys(held).find((name) => Array.isArray(held[name]));
  return key === undefined ? page : { ...held, [key]: [...held[key], ...(page[key] ?? [])] };
}
