import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { download } from './download.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const args = parseArgs(process.argv.slice(2));
const configPath = resolve(
  args.config ?? resolve(root, 'reference/github-api-surface.config.json'),
);
const jsonOutputPath = resolve(args.output ?? resolve(root, 'reference/github-api-surface.json'));
const jsonCopyPaths = args.output
  ? []
  : [resolve(root, 'docs/_assets/reference/github-api-surface.json')];
const packageVersion = parseJson(await readFile(resolve(root, 'package.json'), 'utf8')).version;
const config = parseJson(await readFile(configPath, 'utf8'));
const openApi = await loadOpenApi(config.rest.source, args.openapi);
let configChanged = false;

if (args.graphqlSnapshot) {
  const snapshotPath = resolve(args.graphqlSnapshot);
  if (args.check) await assertGraphqlSnapshot(config, snapshotPath);
  else {
    await updateGraphqlSnapshot(config, snapshotPath);
    configChanged = true;
  }
}

if (args.updateRestSnapshot) {
  if (args.check) throw new Error('--update-rest-snapshot cannot be combined with --check');
  config.rest.reviewedOperations = listRelevantRestOperations(config, openApi);
  configChanged = true;
}

const register = buildRegister(config, openApi);
const json = `${JSON.stringify(register, null, 2)}\n`;

if (configChanged) await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

if (args.check) {
  for (const path of [jsonOutputPath, ...jsonCopyPaths]) await assertCurrent(path, json);
  console.log(`GitHub API surface is current: ${register.summary.total} operations.`);
} else {
  for (const path of [jsonOutputPath, ...jsonCopyPaths]) await writeFile(path, json);
  console.log(`Generated ${register.summary.total} GitHub API dispositions.`);
}

function parseArgs(values) {
  const PATH_OPTIONS = {
    '--config': 'config',
    '--output': 'output',
    '--openapi': 'openapi',
    '--graphql-snapshot': 'graphqlSnapshot',
  };
  const parsed = {
    check: false,
    config: undefined,
    output: undefined,
    openapi: undefined,
    graphqlSnapshot: undefined,
    updateRestSnapshot: false,
  };
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (value === '--check') {
      parsed.check = true;
      continue;
    }
    if (value === '--update-rest-snapshot') {
      parsed.updateRestSnapshot = true;
      continue;
    }
    if (Object.hasOwn(PATH_OPTIONS, value)) {
      const next = values[index + 1];
      if (!next) throw new Error(`${value} needs a path`);
      parsed[PATH_OPTIONS[value]] = next;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${value}`);
  }
  return parsed;
}

async function loadOpenApi(source, localPath) {
  const bytes = localPath ? await readFile(resolve(localPath)) : await download(source.url);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== source.sha256.trim().toLowerCase()) {
    throw new Error(`OpenAPI SHA-256 mismatch: expected ${source.sha256}, received ${digest}`);
  }
  return parseJson(bytes.toString('utf8'));
}

/**
 * The release each implemented route arrived in, by route.
 *
 * Recorded per route rather than assumed: the register is attached to every
 * GitHub Release, so an operation claiming a release it did not ship in is a
 * published statement that is simply false. A route listed twice would make
 * the answer depend on iteration order, so it is rejected outright.
 */
function arrivalsByRoute(config) {
  return arrivals(config.rest.implementedRoutes, 'rest.implementedRoutes');
}

/**
 * The release each implemented operation arrived in, by its identity.
 *
 * Shared by both transports: a mutation octoform sends is as much a part of
 * what a release implemented as a REST route is, and a register that recorded
 * only one of them would keep saying an implemented mutation is planned.
 */
function arrivals(declared, where) {
  const found = new Map();
  for (const [version, names] of Object.entries(declared ?? {})) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
      throw new Error(`${where} has a key that is not a release: ${version}`);
    }
    for (const name of names) {
      const seen = found.get(name);
      if (seen) throw new Error(`${name} is listed as implemented in both ${seen} and ${version}`);
      found.set(name, version);
    }
  }
  return found;
}

function buildRegister(config, openApi) {
  declaredRules(config).forEach(validateRule);
  const routeArrivals = arrivalsByRoute(config);
  const unmatched = new Set(routeArrivals.keys());
  const reviewedOperations = new Set(config.rest.reviewedOperations);
  if (reviewedOperations.size !== config.rest.reviewedOperations.length) {
    throw new Error('Duplicate entry in rest.reviewedOperations');
  }
  const matched = new Set();
  const undispositioned = [];
  const rest = [];
  for (const [path, pathItem] of Object.entries(openApi.paths)) {
    if (!config.rest.scopePrefixes.some((prefix) => path.startsWith(prefix))) continue;
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      const operation = pathItem[method];
      if (!operation) continue;
      const tag = operation.tags?.[0];
      if (!tag) throw new Error(`${method.toUpperCase()} ${path} has no tag`);
      const route = `${method.toUpperCase()} ${path}`;
      const arrivedIn = routeArrivals.get(route);
      const candidate = {
        method: method.toUpperCase(),
        path,
        operationId: operation.operationId,
        tag,
        implemented: Boolean(arrivedIn),
      };
      const policy =
        config.rest.overrides.find((rule) => matchesRule(rule, candidate)) ??
        (method === 'get'
          ? config.rest.readDisposition
          : config.rest.mutationDispositionByTag[tag]);
      if (!policy) {
        throw new Error(`No disposition for ${route} (${tag})`);
      }
      matched.add(policy);
      const reviewedKey = restOperationKey(method, path, operation.operationId);
      if (!reviewedOperations.delete(reviewedKey)) undispositioned.push(reviewedKey);
      rest.push({
        transport: 'rest',
        operation: operation.operationId,
        method: method.toUpperCase(),
        path,
        tag,
        summary: operation.summary ?? '',
        disposition: policy.disposition,
        ...releaseState(policy, arrivedIn, route),
        rationale: policy.rationale,
        rule: policy.id,
        deprecated: Boolean(operation.deprecated),
        githubApps: operation['x-github']?.enabledForGitHubApps ?? null,
        documentation: operation.externalDocs?.url ?? null,
      });
      unmatched.delete(route);
    }
  }
  if (unmatched.size > 0) {
    throw new Error(`Implemented REST routes absent from OpenAPI: ${[...unmatched].join(', ')}`);
  }
  if (undispositioned.length > 0) {
    throw new Error(
      `Relevant REST operations without reviewed disposition:\n${undispositioned.join('\n')}`,
    );
  }
  if (reviewedOperations.size > 0) {
    throw new Error(
      `Reviewed REST operations absent from OpenAPI:\n${[...reviewedOperations].join('\n')}`,
    );
  }

  const mutationArrivals = arrivals(
    config.graphql.implementedMutations,
    'graphql.implementedMutations',
  );
  const graphqlNames = new Set();
  const graphql = config.graphql.mutations.map((mutation) => {
    if (graphqlNames.has(mutation.name))
      throw new Error(`Duplicate GraphQL mutation: ${mutation.name}`);
    graphqlNames.add(mutation.name);
    const arrivedIn = mutationArrivals.get(mutation.name);
    mutationArrivals.delete(mutation.name);
    const candidate = {
      method: 'mutation',
      path: '',
      operationId: mutation.name,
      tag: mutation.family,
      implemented: Boolean(arrivedIn),
    };
    const policy =
      config.graphql.overrides.find((rule) => matchesRule(rule, candidate)) ??
      config.graphql.defaultDisposition;
    matched.add(policy);
    return {
      transport: 'graphql',
      operation: mutation.name,
      method: 'mutation',
      path: null,
      tag: mutation.family,
      summary: '',
      disposition: policy.disposition,
      ...releaseState(policy, arrivedIn, `GraphQL mutation ${mutation.name}`),
      rationale: policy.rationale,
      rule: policy.id,
      deprecated: mutation.deprecated,
      githubApps: null,
      documentation: 'https://docs.github.com/en/graphql/reference/mutations',
    };
  });
  if (mutationArrivals.size > 0) {
    throw new Error(
      `Implemented GraphQL mutations absent from the snapshot: ${[...mutationArrivals.keys()].join(', ')}`,
    );
  }

  assertRulesUsed(config, matched);

  rest.sort(compareOperations);
  graphql.sort(compareOperations);
  const operations = [...rest, ...graphql];
  return {
    schemaVersion: config.schemaVersion,
    generatedFrom: {
      rest: config.rest.source,
      graphql: {
        endpoint: config.graphql.endpoint,
        capturedAt: config.graphql.capturedAt,
        mutationCount: graphql.length,
      },
    },
    summary: summarize(operations),
    operations,
  };
}

function listRelevantRestOperations(config, openApi) {
  const operations = [];
  for (const [path, pathItem] of Object.entries(openApi.paths)) {
    if (!config.rest.scopePrefixes.some((prefix) => path.startsWith(prefix))) continue;
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      const operation = pathItem[method];
      if (!operation) continue;
      operations.push(restOperationKey(method, path, operation.operationId));
    }
  }
  return operations.sort();
}

function restOperationKey(method, path, operationId) {
  if (!operationId) throw new Error(`${method.toUpperCase()} ${path} has no operationId`);
  return `${method.toUpperCase()} ${path} :: ${operationId}`;
}

/** Every disposition rule the configuration declares, across both transports. */
function declaredRules(config) {
  return [
    config.rest.readDisposition,
    ...config.rest.overrides,
    ...Object.values(config.rest.mutationDispositionByTag),
    config.graphql.defaultDisposition,
    ...config.graphql.overrides,
  ];
}

/**
 * Refuse a rule that decides no operation, whether it matches none or earlier
 * rules claim every operation it matches.
 */
function assertRulesUsed(config, matched) {
  const unused = declaredRules(config).filter((rule) => !matched.has(rule));
  if (unused.length > 0) {
    throw new Error(
      `Disposition rules matching no operation: ${unused.map((rule) => rule.id).join(', ')}`,
    );
  }
}

/**
 * A rule restricted to implemented operations states no status or target,
 * which come from the release the operation arrived in. Every other rule
 * states both, consistently with each other and with its disposition.
 */
function validateRule(rule) {
  const context = `Rule ${rule.id}`;
  const dispositions = new Set([
    'observational',
    'declarative',
    'sensitive-declarative',
    'operational',
    'excluded',
  ]);
  if (!dispositions.has(rule.disposition)) {
    throw new Error(`${context} has invalid disposition: ${rule.disposition}`);
  }
  if (!rule.rationale?.trim()) throw new Error(`${context} needs a rationale`);
  if (rule.implemented) {
    if (rule.status !== undefined || rule.target !== undefined) {
      throw new Error(`${context} covers implemented operations and takes no status or target`);
    }
    return;
  }
  if (!['planned', 'not-planned', 'excluded'].includes(rule.status)) {
    throw new Error(`${context} has invalid status: ${rule.status}`);
  }
  if ((rule.status === 'excluded') !== (rule.disposition === 'excluded')) {
    throw new Error(`${context} must be excluded in both disposition and status, or in neither`);
  }
  if (rule.status !== 'planned' && rule.target !== null) {
    throw new Error(`${context} is ${rule.status} but has a target release`);
  }
  if (rule.status === 'planned' && !/^\d+\.\d+\.\d+$/.test(rule.target ?? '')) {
    throw new Error(`${context} needs a complete x.y.z target release`);
  }
}

/** The target and status of an operation, refusing a plan for a release already reached. */
function releaseState(rule, arrivedIn, operation) {
  if (arrivedIn) return { target: arrivedIn, status: `implemented-v${arrivedIn}` };
  if (rule.status === 'planned' && compareVersions(rule.target, packageVersion) <= 0) {
    throw new Error(
      `${operation} is planned for ${rule.target}, which is not after version ${packageVersion}`,
    );
  }
  return { target: rule.target, status: rule.status };
}

function compareVersions(left, right) {
  return left.localeCompare(right, 'en', { numeric: true });
}

function matchesRule(rule, candidate) {
  if (rule.implemented && !candidate.implemented) return false;
  if (rule.methods && !rule.methods.includes(candidate.method)) return false;
  if (rule.tags && !rule.tags.includes(candidate.tag)) return false;
  if (rule.operationIds && !rule.operationIds.includes(candidate.operationId)) return false;
  if (rule.operationPattern && !new RegExp(rule.operationPattern).test(candidate.operationId)) {
    return false;
  }
  if (rule.pathPattern && !new RegExp(rule.pathPattern).test(candidate.path)) return false;
  return true;
}

function compareOperations(left, right) {
  return `${left.transport}:${left.path ?? ''}:${left.method}:${left.operation}`.localeCompare(
    `${right.transport}:${right.path ?? ''}:${right.method}:${right.operation}`,
  );
}

function summarize(operations) {
  const byTransport = countBy(operations, (operation) => operation.transport);
  const byDisposition = countBy(operations, (operation) => operation.disposition);
  const byTarget = countBy(operations, (operation) => operation.target ?? 'none');
  /**
   * Counted separately from `byTarget`, which an implemented operation shares
   * with everything still aimed at the same release: without this, three
   * operations that shipped in a release and three hundred planned for it are
   * one indistinguishable number.
   */
  const done = operations.filter((operation) => implementedIn(operation) !== undefined);
  const byImplementedIn = countBy(done, implementedIn);
  const deprecated = operations.filter((operation) => operation.deprecated).length;
  const byStatus = countBy(operations, (operation) =>
    implementedIn(operation) === undefined ? operation.status : 'implemented',
  );
  return {
    total: operations.length,
    implemented: done.length,
    deprecated,
    byTransport,
    byDisposition,
    byStatus,
    byTarget,
    byImplementedIn,
  };
}

/** The release an operation shipped in, or undefined while it is not implemented. */
function implementedIn(operation) {
  return operation.status.startsWith('implemented-v')
    ? operation.status.slice('implemented-v'.length)
    : undefined;
}

function countBy(items, keyFor) {
  return Object.fromEntries(
    [
      ...items.reduce((counts, item) => {
        const key = keyFor(item);
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return counts;
      }, new Map()),
    ].sort(([left], [right]) => left.localeCompare(right)),
  );
}

async function updateGraphqlSnapshot(currentConfig, snapshotPath) {
  const source = await readGraphqlSnapshot(snapshotPath);
  currentConfig.graphql.mutations = source
    .map((field) => ({
      name: field.name,
      deprecated: Boolean(field.isDeprecated),
      deprecationReason: field.deprecationReason ?? null,
      family: graphqlFamily(field.name),
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

async function assertGraphqlSnapshot(currentConfig, snapshotPath) {
  const source = await readGraphqlSnapshot(snapshotPath);
  const actual = new Map(
    source.map((field) => [
      field.name,
      {
        deprecated: Boolean(field.isDeprecated),
        deprecationReason: field.deprecationReason ?? null,
      },
    ]),
  );
  const reviewed = new Map(
    currentConfig.graphql.mutations.map((field) => [
      field.name,
      { deprecated: field.deprecated, deprecationReason: field.deprecationReason },
    ]),
  );
  const added = [...actual.keys()].filter((name) => !reviewed.has(name));
  const removed = [...reviewed.keys()].filter((name) => !actual.has(name));
  const changed = [...actual.keys()].filter(
    (name) =>
      reviewed.has(name) && JSON.stringify(actual.get(name)) !== JSON.stringify(reviewed.get(name)),
  );
  if (added.length || removed.length || changed.length) {
    throw new Error(
      `GraphQL mutation snapshot needs review:\nadded: ${added.join(', ') || 'none'}\nremoved: ${removed.join(', ') || 'none'}\nchanged: ${changed.join(', ') || 'none'}`,
    );
  }
}

async function readGraphqlSnapshot(snapshotPath) {
  const source = parseJson(await readFile(snapshotPath, 'utf8'));
  if (!Array.isArray(source)) throw new Error('GraphQL snapshot must be an array');
  const names = source.map((field) => field.name);
  if (new Set(names).size !== names.length)
    throw new Error('GraphQL snapshot contains duplicate mutations');
  if (names.some((name) => typeof name !== 'string' || !name)) {
    throw new Error('GraphQL snapshot contains a mutation without a name');
  }
  return source;
}

function graphqlFamily(name) {
  if (/Enterprise|Organization|Team|IpAllowList|VerifiableDomain/.test(name))
    return 'organization-governance';
  if (/Repository|BranchProtection|Ref|Topics|Environment/.test(name))
    return 'repository-governance';
  if (/Project/.test(name)) return 'projects';
  if (/PullRequest|Review|Deployment|Check/.test(name)) return 'delivery';
  if (/Issue|Label|Assignable|Comment|Discussion|Reaction|Upvote|Star/.test(name))
    return 'collaboration';
  if (/Sponsor/.test(name)) return 'sponsors';
  if (/Migration|Attribution/.test(name)) return 'migrations';
  return 'user-and-platform';
}

async function assertCurrent(path, expected) {
  let actual;
  try {
    actual = await readFile(path, 'utf8');
  } catch {
    throw new Error(`Missing generated file: ${path}`);
  }
  if (actual !== expected) throw new Error(`Generated file is stale: ${path}`);
}

function parseJson(value) {
  return JSON.parse(value.replace(/^\uFEFF/, ''));
}
