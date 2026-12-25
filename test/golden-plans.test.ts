/**
 * What the CLI plans, sends and reports for every resource family, held to
 * files recorded from it, so that a change of engine can be shown to change
 * nothing.
 *
 * The files are rewritten only when `UPDATE_GOLDEN=1` is set outside CI.
 */

import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { CONFIG } from '../src/config/shape.js';
import type { Field, ObjectShape } from '../src/types/shape.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import type { FakeRequest } from './support/fake-github.js';
import { SCENARIOS } from './support/golden-scenarios.js';
import type { Scenario } from './support/golden-scenarios.js';

const ROOT = fileURLToPath(new URL('../../test/golden/', import.meta.url));
const UPDATE = process.env.UPDATE_GOLDEN === '1';
const VERSION = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;

/**
 * Everything that may differ between two runs of the same code: the temporary
 * directory a run happens in and the separator after it, the package version,
 * and line endings.
 */
function normalize(text: string, dir: string): string {
  /** The longer spelling goes first, since one can contain the other. */
  const spellings = [realpathSync(dir), dir]
    .flatMap((path) => [JSON.stringify(path).slice(1, -1), path])
    .sort((a, b) => b.length - a.length);
  return spellings
    .reduce((held, path) => held.replaceAll(path, '<dir>'), text)
    .replace(/<dir>(?:\\\\|\\)/g, '<dir>/')
    .replaceAll(VERSION, '<version>')
    .replace(/\r\n/g, '\n');
}

const isRead = (request: FakeRequest): boolean =>
  request.method === 'GET' ||
  (request.path === '/graphql' && /^\s*query\b/.test((request.body as { query: string }).query));

/** A request on one line, with GraphQL documents reduced to single spaces. */
function line(request: FakeRequest): string {
  const body =
    request.body === undefined
      ? ''
      : ` ${JSON.stringify(request.body, (key, value: unknown) => {
          /** A sealed box differs every time it is made. */
          if (key === 'encrypted_value') return '<box>';
          return key === 'query' && typeof value === 'string'
            ? value.replace(/\s+/g, ' ').trim()
            : value;
        })}`;
  return `${request.method} ${request.path}${request.query ?? ''}${body}`;
}

/**
 * Reads run concurrently and are compared as a sorted multiset. Writes are
 * made one repository at a time and compared in the order they were sent.
 */
function requests(run: CliRun): string {
  const reads = run.requests.filter(isRead).map(line).sort();
  const writes = run.requests.filter((request) => !isRead(request)).map(line);
  return `${JSON.stringify({ writes, reads }, null, 2)}\n`;
}

const output = (run: CliRun): string =>
  `exit ${run.status}\n--- stdout\n${run.stdout}--- stderr\n${run.stderr}`;

function document(run: CliRun): string {
  const printed = run.stdout === '' ? null : (JSON.parse(run.stdout) as unknown);
  return `${JSON.stringify({ exit: run.status, document: printed, stderr: run.stderr }, null, 2)}\n`;
}

const slow = ['--concurrency', '1'];

async function record(scenario: Scenario): Promise<Record<string, string>> {
  const target: Fixture = fixture(scenario.config, structuredClone(scenario.owners));
  for (const [name, content] of Object.entries(scenario.files ?? {})) {
    writeFileSync(join(target.dir, name), content, 'utf8');
  }
  target.edit((state) => Object.assign(state, structuredClone(scenario.state ?? {})));

  const run = (args: string[]): Promise<CliRun> =>
    target.run(args, undefined, { env: scenario.env });
  const planned = await run(['plan', '--format', 'json', ...slow]);
  const text = await run(['plan', ...slow]);
  const applied = await run(['apply', '--yes', '--allow-destructive', ...slow]);
  const again = await run(['plan', '--format', 'json', ...slow]);

  const files: Record<string, string> = {
    'plan.json': document(planned),
    'plan.txt': output(text),
    'plan.requests.json': requests(planned),
    'apply.txt': output(applied),
    'apply.requests.json': requests(applied),
    'replan.json': document(again),
  };
  for (const command of scenario.commands ?? []) {
    /** Commands that would ask are answered in advance, under the same file name. */
    const asks = command.includes('--apply') || command.includes('sync');
    const recorded = await run(asks ? [...command, '--yes'] : command);
    files[`${command.join('-').replaceAll('--', '')}.txt`] =
      `${output(recorded)}--- requests\n${requests(recorded)}`;
  }
  return Object.fromEntries(
    Object.entries(files).map(([name, content]) => [name, normalize(content, target.dir)]),
  );
}

function entries(dir: string): string[] {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
}

test('golden files are never rewritten in CI', () => {
  assert.equal(UPDATE && Boolean(process.env.CI), false);
});

describe('golden plans', { concurrency: true }, () => {
  for (const scenario of SCENARIOS) {
    test(scenario.name, async () => {
      const files = await record(scenario);
      const dir = join(ROOT, scenario.name);
      if (UPDATE && !process.env.CI) {
        rmSync(dir, { recursive: true, force: true });
        mkdirSync(dir, { recursive: true });
        for (const [name, content] of Object.entries(files)) {
          writeFileSync(join(dir, name), content, 'utf8');
        }
      }
      assert.deepEqual(entries(dir), Object.keys(files).sort(), 'missing or extra golden files');
      for (const [name, content] of Object.entries(files)) {
        assert.equal(content, readFileSync(join(dir, name), 'utf8'), `${scenario.name}/${name}`);
      }
    });
  }
});

/** The routes only the operational capabilities name. */
function operationalRoutes(): RegExp[] {
  const { capabilities } = JSON.parse(readFileSync('reference/capabilities.json', 'utf8')) as {
    capabilities: Array<{ id: string; writeRoutes: string[]; readRoutes: string[] }>;
  };
  const operational = new Set([
    'organization-membership-commands',
    'workflow-operations',
    'workflow-run-operations',
    'runner-operations',
    'webhook-delivery-operations',
    'interaction-limit-operations',
  ]);
  const routesOf = (wanted: boolean): string[] =>
    capabilities
      .filter((entry) => operational.has(entry.id) === wanted)
      .flatMap((entry) => [...entry.readRoutes, ...entry.writeRoutes]);
  const managed = new Set(routesOf(false));
  return routesOf(true)
    .filter((route) => !managed.has(route))
    .map((route) => new RegExp(`^${route.replace(/\{[^}]+\}/g, '[^/?]+')}(?:[ ?]|$)`));
}

test('applying a scenario sends no request of an operation', () => {
  const routes = operationalRoutes();
  assert.ok(routes.length > 0);
  for (const scenario of SCENARIOS) {
    const sent = JSON.parse(
      readFileSync(join(ROOT, scenario.name, 'apply.requests.json'), 'utf8'),
    ) as { writes: string[]; reads: string[] };
    for (const request of [...sent.writes, ...sent.reads]) {
      assert.ok(!routes.some((route) => route.test(request)), `${scenario.name}: ${request}`);
    }
  }
});

test('every golden directory belongs to a scenario', () => {
  assert.deepEqual(entries(ROOT), SCENARIOS.map((scenario) => scenario.name).sort());
});

/**
 * The name a field is counted under. An owner's fields count once whether they
 * sit at the root or under `owners`, and a repository entry or an organisation
 * ruleset counts only for what it adds to what it shares.
 */
function fieldsOf(shape: ObjectShape): Array<[string, Field]> {
  const shared: Record<string, string> = {
    OwnerBlock: 'Config',
    RepoEntry: 'PolicySet',
    OrganizationRulesetPolicy: 'RulesetPolicy',
    OrganizationActionsProtectionPolicy: 'ActionsProtectionPolicy',
  };
  return Object.entries(shape.fields).map(([name, field]) => {
    const own = name === 'type' || name === 'repositories';
    return [`${own ? shape.name : (shared[shape.name] ?? shape.name)}.${name}`, field];
  });
}

function declarable(shape: ObjectShape, found = new Set<string>()): Set<string> {
  for (const [name, field] of fieldsOf(shape)) {
    const seen = found.has(name);
    found.add(name);
    if (seen) continue;
    const held = field.shape;
    if (held.kind === 'object' || held.kind === 'object-list') declarable(held.of(), found);
    if (held.kind === 'map') {
      const value = held.of();
      if (value.kind === 'object') declarable(value.of(), found);
    }
  }
  return found;
}

function declared(shape: ObjectShape, value: unknown, found: Set<string>): void {
  if (typeof value !== 'object' || value === null) return;
  for (const [name, field] of fieldsOf(shape)) {
    const held = (value as Record<string, unknown>)[name.slice(name.indexOf('.') + 1)];
    if (held === undefined) continue;
    found.add(name);
    const kind = field.shape;
    if (kind.kind === 'object') declared(kind.of(), held, found);
    if (kind.kind === 'object-list') {
      for (const item of held as unknown[]) declared(kind.of(), item, found);
    }
    if (kind.kind === 'map') {
      const entry = kind.of();
      if (entry.kind !== 'object') continue;
      for (const item of Object.values(held as object)) declared(entry.of(), item, found);
    }
  }
}

test('every field the configuration accepts is declared by some scenario', () => {
  const found = new Set<string>();
  for (const scenario of SCENARIOS) {
    declared(CONFIG, parse(scenario.config), found);
    for (const [name, content] of Object.entries(scenario.files ?? {})) {
      if (name.endsWith('.yml')) declared(CONFIG, parse(content), found);
    }
  }
  assert.deepEqual(
    [...declarable(CONFIG)].filter((name) => !found.has(name)).sort(),
    [],
    'declared by no scenario',
  );
});
