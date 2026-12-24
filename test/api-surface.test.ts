import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

type Policy = {
  disposition: string;
  target: string | null;
  rationale: string;
};

type RegisterOperation = Policy & {
  transport: 'rest' | 'graphql';
  operation: string;
  method: string;
  path: string | null;
  status: string;
  rule: string;
  deprecated: boolean;
};

type Register = {
  schemaVersion: number;
  generatedFrom: {
    rest: { apiVersion: string; commit: string; sha256: string };
    graphql: { capturedAt: string; mutationCount: number };
  };
  summary: {
    total: number;
    implemented: number;
    byTransport: Record<string, number>;
    byDisposition: Record<string, number>;
    byStatus: Record<string, number>;
    byTarget: Record<string, number>;
    byImplementedIn: Record<string, number>;
  };
  operations: RegisterOperation[];
};

type SurfaceConfig = {
  schemaVersion: number;
  rest: {
    implementedRoutes: Record<string, string[]>;
    reviewedOperations: string[];
  };
  graphql: {
    implementedMutations: Record<string, string[]>;
    mutations: Array<{ name: string; deprecated: boolean }>;
  };
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const register = readJson<Register>('reference/github-api-surface.json');
const config = readJson<SurfaceConfig>('reference/github-api-surface.config.json');
const { version } = readJson<{ version: string }>('package.json');
const generator = resolve(root, 'scripts/generate-api-surface.mjs');
const dispositions = new Set([
  'observational',
  'declarative',
  'sensitive-declarative',
  'operational',
  'excluded',
]);

test('the generated API surface has valid complete dispositions', () => {
  assert.equal(register.schemaVersion, config.schemaVersion);
  assert.equal(register.summary.total, register.operations.length);
  assert.equal(register.summary.total, 1_428);
  assert.equal(register.summary.byTransport.rest, 1_140);
  assert.equal(register.summary.byTransport.graphql, 288);
  assert.equal(register.generatedFrom.rest.apiVersion, '2026-03-10');
  assert.match(register.generatedFrom.rest.commit, /^[0-9a-f]{40}$/);
  assert.match(register.generatedFrom.rest.sha256, /^[0-9a-f]{64}$/);

  const identities = new Set<string>();
  for (const operation of register.operations) {
    const identity = `${operation.transport}:${operation.method}:${operation.path ?? ''}:${operation.operation}`;
    assert.equal(identities.has(identity), false, `duplicate operation ${identity}`);
    identities.add(identity);
    assert.equal(dispositions.has(operation.disposition), true, identity);
    assert.ok(operation.rationale.trim(), identity);
    assert.equal(operation.status === 'excluded', operation.disposition === 'excluded', identity);
    if (operation.status === 'not-planned' || operation.status === 'excluded') {
      assert.equal(operation.target, null, identity);
    } else assert.match(operation.target ?? '', /^\d+\.\d+\.\d+$/, identity);
  }
});

/**
 * Operations octoform will never perform, for one of two reasons: it has
 * decided not to, or it cannot.
 *
 * The list is exhaustive on purpose. Excluding an operation is a promise that
 * no release will ever reach for it, and a promise is exactly the kind of thing
 * that should not be able to grow by one line without anybody noticing.
 */
const NEVER_PERFORMED = {
  /** Destroying or handing away an account or a repository, which nothing undoes. */
  irreversible: [
    'graphql:transferEnterpriseOrganization',
    'rest:orgs/delete',
    'rest:repos/delete',
    'rest:repos/transfer',
  ],
  /**
   * Out of reach rather than out of scope: every fine-grained personal access
   * token endpoint states that only GitHub Apps can use it, and octoform
   * authenticates with a personal access token.
   */
  beyondTheCredentials: [
    'rest:orgs/list-pat-grant-repositories',
    'rest:orgs/list-pat-grant-request-repositories',
    'rest:orgs/list-pat-grant-requests',
    'rest:orgs/list-pat-grants',
    'rest:orgs/review-pat-grant-request',
    'rest:orgs/review-pat-grant-requests-in-bulk',
    'rest:orgs/update-pat-access',
    'rest:orgs/update-pat-accesses',
  ],
};

test('the operations octoform will never perform are exactly the ones it says', () => {
  const excluded = register.operations
    .filter((operation) => operation.disposition === 'excluded')
    .map((operation) => `${operation.transport}:${operation.operation}`)
    .sort();

  assert.deepEqual(
    excluded,
    [...NEVER_PERFORMED.irreversible, ...NEVER_PERFORMED.beyondTheCredentials].sort(),
  );
});

test('every relevant REST operation is explicitly reviewed', () => {
  const reviewed = new Set(config.rest.reviewedOperations);
  assert.equal(reviewed.size, config.rest.reviewedOperations.length);
  const generated = register.operations
    .filter((operation) => operation.transport === 'rest')
    .map((operation) => `${operation.method} ${operation.path} :: ${operation.operation}`);
  assert.deepEqual(new Set(generated), reviewed);
  assert.equal(register.summary.byTransport.rest, reviewed.size);
});

test('the GraphQL mutation snapshot and generated register agree', () => {
  const configured = new Map(config.graphql.mutations.map((mutation) => [mutation.name, mutation]));
  const generated = register.operations.filter((operation) => operation.transport === 'graphql');
  assert.equal(configured.size, config.graphql.mutations.length);
  assert.equal(register.generatedFrom.graphql.mutationCount, generated.length);
  assert.equal(register.summary.byTransport.graphql, generated.length);
  for (const operation of generated) {
    const mutation = configured.get(operation.operation);
    assert.ok(mutation, operation.operation);
    assert.equal(operation.deprecated, mutation.deprecated);
  }
});

/** Flatten a release-to-names map, refusing a name claimed by two releases. */
function declaredArrivals(byRelease: Record<string, string[]>): Map<string, string> {
  const declared = new Map<string, string>();
  for (const [version, names] of Object.entries(byRelease)) {
    for (const name of names) {
      assert.equal(declared.has(name), false, `${name} is declared under two releases`);
      declared.set(name, version);
    }
  }
  return declared;
}

/** What the register says shipped, by transport, keyed as that transport is. */
function stampedArrivals(transport: 'rest' | 'graphql'): Map<string, string> {
  return new Map(
    register.operations
      .filter(
        (operation) =>
          operation.transport === transport && operation.status.startsWith('implemented-v'),
      )
      .map((operation) => [
        transport === 'rest' ? `${operation.method} ${operation.path}` : operation.operation,
        operation.status.slice('implemented-v'.length),
      ]),
  );
}

test('every implemented route is stamped with the release it actually arrived in', () => {
  assert.deepEqual(stampedArrivals('rest'), declaredArrivals(config.rest.implementedRoutes));
});

test('an implemented mutation stops being reported as planned, like an implemented route', () => {
  const declared = declaredArrivals(config.graphql.implementedMutations);
  assert.ok(declared.size > 0, 'octoform sends at least one mutation');
  assert.deepEqual(stampedArrivals('graphql'), declared);
});

test('the implemented counts add up across both transports', () => {
  const rest = declaredArrivals(config.rest.implementedRoutes);
  const graphql = declaredArrivals(config.graphql.implementedMutations);
  assert.equal(register.summary.implemented, rest.size + graphql.size);

  const perRelease = new Map<string, number>();
  for (const version of [...rest.values(), ...graphql.values()]) {
    perRelease.set(version, (perRelease.get(version) ?? 0) + 1);
  }
  for (const [version, count] of perRelease) {
    assert.equal(register.summary.byImplementedIn[version], count, version);
  }
});

test('no operation is planned for a release the package has already reached', () => {
  const overdue = register.operations.filter(
    (operation) =>
      operation.status === 'planned' &&
      (operation.target ?? '').localeCompare(version, 'en', { numeric: true }) <= 0,
  );
  assert.deepEqual(overdue, []);
});

test('the status counts cover every operation', () => {
  const counts: Record<string, number> = {};
  for (const operation of register.operations) {
    const status = operation.status.startsWith('implemented-v') ? 'implemented' : operation.status;
    counts[status] = (counts[status] ?? 0) + 1;
  }
  assert.deepEqual(register.summary.byStatus, counts);
});

/**
 * `byTarget` counts an implemented operation under the release it shipped in,
 * so a reached release can hold nothing else.
 */
test('a reached release is targeted only by what shipped in it', () => {
  const reached = Object.entries(register.summary.byImplementedIn).filter(
    ([release]) => release.localeCompare(version, 'en', { numeric: true }) <= 0,
  );
  assert.ok(reached.length > 0);
  for (const [release, count] of reached) {
    assert.equal(register.summary.byTarget[release], count, release);
  }
});

test('the generator accepts a plan for a later release', async () => {
  const result = await generate([plannedRule('later', '999.0.0')]);
  assert.equal(result.status, 0, result.stderr);
});

test('the generator refuses a plan for the released version, naming the operation', async () => {
  const result = await generate([plannedRule('shipped', version)]);
  assert.notEqual(result.status, 0);
  assert.ok(
    result.stderr.includes(`PATCH /repos/{owner}/{repo} is planned for ${version}`),
    result.stderr,
  );
});

test('the generator refuses a target on an operation that is not planned', async () => {
  const result = await generate([{ ...plannedRule('stray', '999.0.0'), status: 'not-planned' }]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Rule stray is not-planned but has a target release/);
});

test('the generator refuses an incomplete target release', async () => {
  const result = await generate([plannedRule('partial', '999.0')]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Rule partial needs a complete x\.y\.z target release/);
});

test('the generator refuses a rule that matches no operation', async () => {
  const result = await generate([
    plannedRule('later', '999.0.0'),
    { ...plannedRule('idle', '999.0.0'), pathPattern: '/nowhere$' },
  ]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Disposition rules matching no operation: idle/);
});

function plannedRule(id: string, target: string) {
  return {
    id,
    pathPattern: '^/repos/',
    methods: ['PATCH'],
    disposition: 'declarative',
    status: 'planned',
    target,
    rationale: 'Fixture rule.',
  };
}

/** Run the generator offline over a REST read, a REST update, and a GraphQL mutation. */
async function generate(overrides: unknown[]) {
  const directory = await mkdtemp(resolve(tmpdir(), 'octoform-api-surface-'));
  try {
    const openApiPath = resolve(directory, 'openapi.json');
    const configPath = resolve(directory, 'config.json');
    const openApi = JSON.stringify({
      paths: {
        '/repos/{owner}/{repo}': {
          get: { operationId: 'repos/get', tags: ['repos'] },
          patch: { operationId: 'repos/update', tags: ['repos'] },
        },
      },
    });
    const workflow = {
      id: 'workflow',
      disposition: 'operational',
      status: 'not-planned',
      target: null,
      rationale: 'Fixture rule.',
    };
    await writeFile(openApiPath, openApi);
    await writeFile(
      configPath,
      JSON.stringify({
        schemaVersion: config.schemaVersion,
        rest: {
          source: { sha256: createHash('sha256').update(openApi).digest('hex') },
          scopePrefixes: ['/repos/'],
          reviewedOperations: [
            'GET /repos/{owner}/{repo} :: repos/get',
            'PATCH /repos/{owner}/{repo} :: repos/update',
          ],
          readDisposition: { ...workflow, id: 'read' },
          overrides,
          mutationDispositionByTag: {},
        },
        graphql: {
          defaultDisposition: workflow,
          overrides: [],
          mutations: [{ name: 'updateRepository', deprecated: false, family: 'fixture' }],
        },
      }),
    );
    const options = ['--config', configPath, '--openapi', openApiPath];
    return spawnSync(
      process.execPath,
      [generator, ...options, '--output', resolve(directory, 'register.json')],
      { encoding: 'utf8' },
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(resolve(root, path), 'utf8')) as T;
}
