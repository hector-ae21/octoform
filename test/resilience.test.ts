/** Which requests are sent again, against a real client over a scripted `fetch`. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Octokit } from '@octokit/rest';
import { applyResilience, stoppedRequests } from '../src/transports/resilience.js';
import { graphqlRequest } from '../src/transports/graphql.js';
import { errorCode, errorExitStatus } from '../src/exit-status.js';
import { createClient, paginateAll } from '../src/transports/rest.js';
import { readFailure } from '../src/resources/diagnostics.js';
import { inspectCapabilities } from '../src/commands/inspect.js';
import { detectRulesetCapability, getRepoDetail } from '../src/github/client.js';
import { capability } from '../src/github/capabilities.js';
import { planRepo } from '../src/core/plan.js';
import { EXIT_FAILED } from '../src/cli-exit-codes.js';
import type { ResilienceOptions } from '../src/types/index.js';

const START = Date.parse('2026-01-01T00:00:00.000Z');
const TOKEN = 'ghp_secretsecretsecret';

interface Reply {
  status?: number;
  headers?: Record<string, string>;
  data?: unknown;
}

/** A network failure instead of an answer. */
const OFFLINE = 'offline';

/** A client whose requests get these replies in turn, the last one for good, on a fake clock. */
function client(
  replies: Array<Reply | typeof OFFLINE>,
  overrides: Partial<ResilienceOptions> = {},
) {
  const sent: string[] = [];
  const sleeps: number[] = [];
  const announced: string[] = [];
  let time = START;
  const fetch = async (input: unknown, init?: { method?: string }): Promise<Response> => {
    const reply = replies[Math.min(sent.length, replies.length - 1)] ?? {};
    sent.push(`${init?.method} ${new URL(String(input)).pathname}`);
    if (reply === OFFLINE) throw new TypeError('fetch failed');
    return new Response(reply.data === '' ? '' : JSON.stringify(reply.data ?? {}), {
      status: reply.status ?? 200,
      headers: { 'content-type': 'application/json', ...reply.headers },
    });
  };
  const octokit = new Octokit({
    auth: TOKEN,
    log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
    request: { fetch },
  });
  applyResilience(octokit, {
    now: () => time,
    sleep: async (milliseconds) => {
      sleeps.push(milliseconds);
      time += milliseconds;
    },
    random: () => 1,
    announce: (message) => announced.push(message),
    ...overrides,
  });
  return { octokit, sent, sleeps, announced };
}

const read = (octokit: Octokit) => octokit.request('GET /user');
const write = (octokit: Octokit) =>
  octokit.request('POST /orgs/{org}/teams', { org: 'acme', name: 'secret-body' });

for (const status of [500, 502, 503, 504]) {
  test(`a read answered ${status} is sent three more times, waiting longer each time`, async () => {
    const { octokit, sent, sleeps, announced } = client([{ status }]);
    await assert.rejects(read(octokit), { status });
    assert.equal(sent.length, 4);
    assert.deepEqual(sleeps, [1000, 2000, 4000]);
    assert.deepEqual(announced, []);
  });
}

test('backoff is spread by the random source', async () => {
  const { octokit, sleeps } = client([{ status: 502 }], { random: () => 0 });
  await assert.rejects(read(octokit));
  assert.deepEqual(sleeps, [500, 1000, 2000]);
});

test('a read that got no answer is sent again', async () => {
  const { octokit, sent } = client([OFFLINE, {}]);
  assert.equal((await read(octokit)).status, 200);
  assert.equal(sent.length, 2);
});

test('a HEAD request is a read', async () => {
  const { octokit, sent } = client([{ status: 503 }, {}]);
  await octokit.request('HEAD /user');
  assert.equal(sent.length, 2);
});

test('retry-after on a server error is honored', async () => {
  const { octokit, sleeps } = client([{ status: 503, headers: { 'retry-after': '7' } }, {}]);
  await read(octokit);
  assert.deepEqual(sleeps, [7000]);
});

test('a server error asking for a wait over the limit fails at once', async () => {
  const { octokit, sent } = client([{ status: 503, headers: { 'retry-after': '61' } }]);
  await assert.rejects(read(octokit), { status: 503 });
  assert.equal(sent.length, 1);
});

test('a settled failure is not sent again', async () => {
  const { octokit, sent } = client([{ status: 422 }]);
  await assert.rejects(read(octokit), { status: 422 });
  assert.equal(sent.length, 1);
});

test('a POST answered 502 is sent once', async () => {
  const { octokit, sent } = client([{ status: 502 }]);
  await assert.rejects(write(octokit), { status: 502 });
  assert.equal(sent.length, 1);
});

test('a POST that got no answer is sent once', async () => {
  const { octokit, sent } = client([OFFLINE, {}]);
  await assert.rejects(write(octokit));
  assert.equal(sent.length, 1);
});

test('a POST answered 429 is sent again after the wait GitHub asks for', async () => {
  const { octokit, sent, sleeps, announced } = client([
    { status: 429, headers: { 'retry-after': '30' } },
    {},
  ]);
  await write(octokit);
  assert.equal(sent.length, 2);
  assert.deepEqual(sleeps, [30_000]);
  assert.deepEqual(announced, [
    'GitHub rate limit reached; waiting 30 s, until 2026-01-01T00:00:30.000Z.',
  ]);
});

for (const [sign, reply, wait] of [
  ['retry-after', { headers: { 'retry-after': '5' } }, 5000],
  [
    'an exhausted budget',
    {
      headers: {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': String(START / 1000 + 40),
      },
    },
    40_000,
  ],
  [
    'the secondary-limit message',
    { data: { message: 'You have exceeded a secondary rate limit.' } },
    60_000,
  ],
] as const) {
  test(`a 403 with ${sign} is a rate limit, waited out for a write too`, async () => {
    const { octokit, sent, sleeps } = client([{ status: 403, ...reply }, {}]);
    await write(octokit);
    assert.equal(sent.length, 2);
    assert.deepEqual(sleeps, [wait]);
  });
}

test('a secondary limit with budget left waits one minute, not until a distant reset', async () => {
  const { octokit, sent, sleeps } = client([
    {
      status: 403,
      headers: {
        'x-ratelimit-remaining': '4999',
        'x-ratelimit-reset': String(START / 1000 + 3000),
      },
      data: { message: 'You have exceeded a secondary rate limit.' },
    },
    {},
  ]);
  await write(octokit);
  assert.equal(sent.length, 2);
  assert.deepEqual(sleeps, [60_000]);
});

const OVER_LIMIT: Reply = {
  status: 403,
  headers: { 'retry-after': '3600' },
  data: { message: 'You have exceeded a secondary rate limit.' },
};
const RESETS = 'GitHub rate limit exceeded; it resets at 2026-01-01T01:00:00.000Z.';

test('a rate limit on the ruleset probe is not read as a refusal', async () => {
  const { octokit } = client([OVER_LIMIT]);
  const result = await detectRulesetCapability(octokit, 'acme', 'thing', 'main');
  assert.equal(result.status, 'unknown');
  assert.equal(result.reason, `branch protection could not be read: ${RESETS}`);
});

for (const [name, replies] of [
  ['the plan', [{ data: { id: 1 } }, OVER_LIMIT, {}]],
  ['the organization rulesets probe', [{ data: { id: 1 } }, {}, OVER_LIMIT, {}]],
  [
    'the ruleset probe',
    [
      { data: { id: 1 } },
      {},
      {},
      { data: { visibility: 'private', default_branch: 'main' } },
      OVER_LIMIT,
    ],
  ],
] as const) {
  test(`inspect capabilities fails when a rate limit cuts ${name} short`, async () => {
    const { octokit } = client([...replies]);
    await assert.rejects(
      inspectCapabilities(octokit, { owner: 'acme' }, 'thing'),
      (error) => errorCode(error) === 'github.rate-limit' && errorExitStatus(error) === 5,
    );
  });
}

test('a rate limit is not reported as a missing Advanced Security plan', async () => {
  const octokit = new Octokit({
    auth: TOKEN,
    log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
    request: {
      fetch: async (input: unknown): Promise<Response> => {
        const limited = String(input).includes('/code-scanning/');
        return new Response(JSON.stringify(limited ? OVER_LIMIT.data : {}), {
          status: limited ? 403 : 200,
          headers: { 'content-type': 'application/json', ...(limited ? OVER_LIMIT.headers : {}) },
        });
      },
    },
  });
  applyResilience(octokit, { now: () => START });
  const base = {
    name: 'thing',
    visibility: 'private' as const,
    archived: false,
    default_branch: 'main',
    description: null,
    homepage: null,
    topics: [],
  };
  const policy = { security: { code_scanning_default_setup: true } };

  const detail = await getRepoDetail(octokit, 'acme', base, policy);
  const [change] = planRepo('acme', detail, policy, {
    rulesetCapability: capability('supported', 'not probed', 'resource-state'),
    ownerKind: 'org',
  });

  assert.equal(
    change?.blocked,
    `current value could not be read, so the change was not attempted: ${RESETS}`,
  );
});

test('a 403 rate limit on a GraphQL request is not classified as forbidden', async () => {
  const { octokit } = client([OVER_LIMIT]);
  const outcome = await send(octokit, QUERY);
  assert.equal(outcome.failures[0]?.kind, 'rate-limited');
});

test('a 403 without rate-limit signs is sent once', async () => {
  const { octokit, sent, sleeps, announced } = client([
    {
      status: 403,
      headers: {
        'x-ratelimit-remaining': '4999',
        'x-ratelimit-reset': String(START / 1000 + 3000),
      },
      data: { message: 'Resource not accessible by personal access token' },
    },
  ]);
  await assert.rejects(read(octokit), { status: 403 });
  assert.equal(sent.length, 1);
  assert.deepEqual(sleeps, []);
  assert.deepEqual(announced, []);
});

test('a rate limit is waited out twice and then fails', async () => {
  const { octokit, sent, sleeps } = client([{ status: 429, headers: { 'retry-after': '10' } }]);
  await assert.rejects(write(octokit), {
    status: 429,
    message: 'GitHub rate limit exceeded; it resets at 2026-01-01T00:00:30.000Z.',
  });
  assert.equal(sent.length, 3);
  assert.deepEqual(sleeps, [10_000, 10_000]);
});

test('a wait over the limit fails at once naming the reset time', async () => {
  const { octokit, sent, sleeps } = client([
    {
      status: 403,
      headers: {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': String(START / 1000 + 3600),
      },
    },
  ]);
  await assert.rejects(read(octokit), (error: Error) => {
    assert.equal(
      error.message,
      'GitHub rate limit exceeded; it resets at 2026-01-01T01:00:00.000Z.',
    );
    assert.equal(errorExitStatus(error), EXIT_FAILED);
    return true;
  });
  assert.equal(sent.length, 1);
  assert.deepEqual(sleeps, []);
});

test('the wait limit can be set', async () => {
  const { octokit, sent } = client([{ status: 429, headers: { 'retry-after': '10' } }], {
    maxWaitMs: 9000,
  });
  await assert.rejects(read(octokit), /rate limit/);
  assert.equal(sent.length, 1);
});

const QUERY = '# mutation in a comment\nquery Viewer { viewer { login } }';
const MUTATION = 'mutation Rename { updateRepository(input: {}) { clientMutationId } }';
const send = (octokit: Octokit, query: string) =>
  graphqlRequest(octokit, query, {}, { attempts: 2, wait: async () => {} });

test('a GraphQL query is sent again after a server error, by the transport alone', async () => {
  const { octokit, sent } = client([{ status: 502 }]);
  const outcome = await send(octokit, QUERY);
  assert.equal(sent.length, 4);
  assert.equal(outcome.failures[0]?.kind, 'unavailable');
});

test('a GraphQL mutation answered 502 is sent once', async () => {
  const { octokit, sent } = client([{ status: 502 }]);
  await send(octokit, MUTATION);
  assert.equal(sent.length, 1);
});

const LIMITED: Reply = {
  headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(START / 1000 + 20) },
  data: { errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] },
};

test('a GraphQL rate limit answered 200 is waited out, for a mutation too', async () => {
  const { octokit, sent, sleeps } = client([LIMITED, { data: { data: { ok: true } } }]);
  const outcome = await send(octokit, MUTATION);
  assert.equal(sent.length, 2);
  assert.deepEqual(sleeps, [20_000]);
  assert.deepEqual(outcome.failures, []);
});

test('a GraphQL rate limit that does not lift is reported as one', async () => {
  const { octokit, sent } = client([LIMITED], { rateLimitRetries: 0 });
  const outcome = await send(octokit, QUERY);
  assert.equal(sent.length, 1);
  assert.equal(outcome.failures[0]?.kind, 'rate-limited');
  assert.match(outcome.failures[0]?.message ?? '', /resets at 2026-01-01T00:00:20\.000Z/);
});

test('a GraphQL answer that carries results is not repeated', async () => {
  const { octokit, sent } = client([
    { data: { data: { first: {} }, errors: [{ type: 'RATE_LIMITED', message: 'partly' }] } },
  ]);
  await send(octokit, MUTATION);
  assert.equal(sent.length, 1);
});

test('requests made while a limit is waited out wait with it', async () => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const waits: number[] = [];
  const { octokit, sent, announced } = client(
    [{ status: 429, headers: { 'retry-after': '30' } }, {}],
    {
      now: () => START,
      sleep: async (milliseconds) => {
        waits.push(milliseconds);
        await held;
      },
    },
  );
  const first = read(octokit);
  while (waits.length === 0) await new Promise(setImmediate);
  const second = read(octokit);
  while (waits.length === 1) await new Promise(setImmediate);
  assert.equal(sent.length, 1, 'the second request is not sent to discover the limit again');
  release();
  await Promise.all([first, second]);
  assert.equal(sent.length, 3);
  assert.deepEqual(waits, [30_000, 30_000]);
  assert.equal(announced.length, 1);
});

test('requests that hit the same limit together announce it once', async () => {
  const limited = { status: 429, headers: { 'retry-after': '30' } };
  const { octokit, announced } = client([limited, limited, {}], {
    now: () => START,
    sleep: async () => {},
  });
  await Promise.all([read(octokit), read(octokit)]);
  assert.equal(announced.length, 1);
});

test('nothing secret is printed or raised', async () => {
  const { octokit, announced } = client([
    {
      status: 429,
      headers: { 'retry-after': '1', 'x-github-request-id': 'secret-header' },
      data: { message: 'secret-response' },
    },
  ]);
  const error = await write(octokit).then(
    () => assert.fail('expected a rate limit'),
    (thrown: unknown) => thrown,
  );
  const printed = [...announced, String((error as Error).stack), JSON.stringify(error)].join('\n');
  assert.doesNotMatch(printed, /ghp_|secret-|Bearer|authorization/i);
});

test('a client created by createClient repeats a refused write', async (context) => {
  let calls = 0;
  context.mock.method(globalThis, 'fetch', async () => {
    calls += 1;
    return new Response('{}', {
      status: calls === 1 ? 429 : 200,
      headers: { 'content-type': 'application/json', 'retry-after': '0' },
    });
  });
  await write(createClient(TOKEN));
  assert.equal(calls, 2);
});

test('a read GitHub gave up on is sent again', async () => {
  const { octokit, sent } = client([{ status: 408 }, { data: { login: 'ana' } }]);

  assert.deepEqual((await read(octokit)).data, { login: 'ana' });
  assert.equal(sent.length, 2);
});

test('a paginated read whose every answer lost its body fails instead of listing nothing', async () => {
  const { octokit, sent } = client([{ status: 200, data: '' }]);

  await assert.rejects(paginateAll(octokit, 'GET /orgs/{org}/repos', { org: 'acme' }), {
    name: 'MissingBodyError',
    message: 'GitHub answered GET /orgs/acme/repos without a body.',
    status: 500,
  });
  assert.equal(sent.length, 4);
});

test('a read that fails for a missing body is a server failure, not a refusal', async () => {
  const { octokit } = client([{ status: 200, data: '' }]);
  const error = await read(octokit).then(
    () => assert.fail('expected a failure'),
    (thrown: unknown) => thrown,
  );

  assert.equal(errorExitStatus(error), EXIT_FAILED);
  assert.equal(errorCode(error), 'github.unavailable');
  assert.equal(stoppedRequests(octokit), undefined);
  assert.deepEqual(readFailure(error), {
    code: 'read.failed',
    reason: 'GitHub answered GET /user without a body.',
  });
});

test('a read whose answer lost its body is sent again, and a write is not', async () => {
  const cut = { status: 200, data: '' };
  const reading = client([cut, { data: { login: 'ana' } }]);
  const writing = client([cut]);
  await read(reading.octokit);
  await write(writing.octokit);

  assert.equal(reading.sent.length, 2);
  assert.equal(writing.sent.length, 1);
});

const EXHAUSTED = {
  'x-ratelimit-remaining': '0',
  'x-ratelimit-reset': String(START / 1000 + 3600),
};

for (const status of [422, 502]) {
  test(`a write answered ${status} is sent once even when it spent the last of the budget`, async () => {
    const { octokit, sent } = client([{ status, headers: EXHAUSTED }]);
    await assert.rejects(write(octokit), { status });
    assert.equal(sent.length, 1);
  });
}

test('a GraphQL mutation refused for another reason is not sent again', async () => {
  const { octokit, sent } = client([
    { data: { data: null, errors: [{ type: 'FORBIDDEN', message: 'no' }] } },
  ]);
  await send(octokit, MUTATION);
  assert.equal(sent.length, 1);
});

test('once the primary limit is spent nothing is sent until it resets', async () => {
  let time = START;
  const { octokit, sent } = client([{ status: 403, headers: EXHAUSTED }, {}], {
    now: () => time,
  });
  await assert.rejects(read(octokit), /resets at 2026-01-01T01:00:00/);

  time = START + 3_599_000;
  await assert.rejects(write(octokit), /resets at 2026-01-01T01:00:00/);
  assert.equal(sent.length, 1);

  time = START + 3_600_000;
  await write(octokit);
  assert.equal(sent.length, 2);
});

test('a long secondary limit does not stop the requests that follow it', async () => {
  const { octokit, sent } = client([OVER_LIMIT, {}]);
  await assert.rejects(read(octokit), /rate limit/);
  await write(octokit);
  assert.equal(sent.length, 2);
});
