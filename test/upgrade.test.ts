/**
 * A configuration of each earlier minor version still loads, resolves to the
 * recorded policy and gives the recorded plan.
 *
 * `differences.json` of a version lists what that version planned otherwise,
 * with the entry of `CHANGELOG.md` that announces it, or `null` when none does.
 * `saved-plan.json` is a plan that version saved with `plan --out`, with its
 * paths made relative.
 * The recorded files are rewritten only when `UPDATE_UPGRADES=1` is set outside CI.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fixture } from './support/cli-harness.js';
import type { CliRun } from './support/cli-harness.js';
import { upgradeWorld } from './support/upgrade-world.js';

const ROOT = fileURLToPath(new URL('../../test/fixtures/upgrades/', import.meta.url));
const UPDATE = process.env.UPDATE_UPGRADES === '1' && !process.env.CI;
const CHANGELOG = readFileSync('CHANGELOG.md', 'utf8').replace(/\s+/g, ' ');
const RECORDED = ['differences.json', 'plan.json', 'policy.json', 'saved-plan.json'];
const PACKAGE = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

/** One thing an earlier version planned otherwise. */
interface Difference {
  /** Id of the change. */
  change: string;
  /** What the earlier version planned, or `null` for no such change. */
  was: Record<string, unknown> | null;
  /** The same members as they are planned now, or `null` for no such change. */
  now: Record<string, unknown> | null;
  /** The version whose changelog announces it and words of that entry. */
  changelog: { version: string; entry: string } | null;
}

interface PlanOwner {
  owner: string;
  result: { changes: Array<{ id: string }>; blocked: Array<{ id: string }> };
}

interface Printed {
  owners: Array<{ owner: string; result: { resolved?: unknown } }>;
}

function recorded(run: CliRun, dir: string, pick: (printed: Printed) => unknown): string {
  const text = JSON.stringify(pick(JSON.parse(run.stdout) as Printed), null, 2);
  const spellings = [realpathSync(dir), dir]
    .map((path) => JSON.stringify(path).slice(1, -1))
    .sort((a, b) => b.length - a.length);
  return `${spellings
    .reduce((held, path) => held.replaceAll(path, '<dir>'), text)
    .replace(/<dir>\\\\/g, '<dir>/')}\n`;
}

/** The changelog section of one version, on one line. */
function section(version: string): string {
  const start = CHANGELOG.indexOf(`## [${version}]`);
  assert.ok(start >= 0, `no changelog section for ${version}`);
  const end = CHANGELOG.indexOf('## [', start + 4);
  return CHANGELOG.slice(start, end < 0 ? undefined : end);
}

const versions = readdirSync(ROOT).sort();

test('every minor version from 0.3 has an upgrade fixture', () => {
  assert.deepEqual(versions, ['0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9']);
});

describe('configurations of earlier versions', { concurrency: true }, () => {
  for (const version of versions) {
    test(`the ${version} configuration loads, resolves and plans as recorded`, async () => {
      const source = join(ROOT, version);
      const read = (name: string): string =>
        readFileSync(join(source, name), 'utf8').replace(/\r\n/g, '\n');
      const world = upgradeWorld();
      const target = fixture(read('octoform.yml'), world.owners);
      for (const name of readdirSync(source)) {
        if (!RECORDED.includes(name)) writeFileSync(join(target.dir, name), read(name), 'utf8');
      }
      target.edit((state) => {
        state.users = world.users;
        state.apps = world.apps;
      });
      const env = { OCTOFORM_SECRET_ONE: 'value' };

      const inspected = await target.run(['inspect', 'config', '--format', 'json'], undefined, {
        env,
      });
      assert.equal(inspected.status, 0, inspected.stderr);
      const planned = await target.run(
        ['plan', '--format', 'json', '--concurrency', '1'],
        undefined,
        { env },
      );
      assert.ok(planned.status === 1 || planned.status === 4, planned.stderr);
      assert.deepEqual(
        planned.writes.filter(({ path }) => path !== '/graphql'),
        [],
      );

      const files = {
        'policy.json': recorded(inspected, target.dir, ({ owners }) =>
          owners.map(({ owner, result }) => ({ owner, resolved: result.resolved })),
        ),
        'plan.json': recorded(planned, target.dir, ({ owners }) => ({
          exit: planned.status,
          owners: owners.map(({ owner, result }) => ({ owner, result })),
        })),
      };
      for (const [name, content] of Object.entries(files)) {
        if (UPDATE) writeFileSync(join(source, name), content, 'utf8');
        assert.equal(content, read(name), `${version}/${name}`);
      }

      const { owners } = JSON.parse(files['plan.json']) as { owners: PlanOwner[] };
      const changes = new Map(
        owners
          .flatMap(({ result }) => [...result.changes, ...result.blocked])
          .map((change) => [change.id, change as unknown as Record<string, unknown>]),
      );
      for (const { change, was, now, changelog } of JSON.parse(
        read('differences.json'),
      ) as Difference[]) {
        const found = changes.get(change);
        const current =
          found && now
            ? Object.fromEntries(Object.keys(now).map((key) => [key, found[key]]))
            : null;
        assert.equal(found === undefined, now === null, change);
        assert.deepEqual(current, now, change);
        assert.notDeepEqual(was, now, change);
        if (changelog) {
          assert.ok(
            section(changelog.version).includes(changelog.entry),
            `${changelog.version} does not say: ${changelog.entry}`,
          );
        }
      }
    });
  }
});

describe('saved plans of earlier versions', { concurrency: true }, () => {
  /** Version 0.3 could not save a plan. */
  for (const version of ['0.4', '0.5', '0.6', '0.7', '0.8', '0.9']) {
    const source = join(ROOT, version);
    const saved = readFileSync(join(source, 'saved-plan.json'), 'utf8');
    /** Only the very version that saved a plan takes it as its own. */
    const own = (JSON.parse(saved) as { octoformVersion: string }).octoformVersion;
    const itsOwn = own === PACKAGE.version;
    const expected = itsOwn ? 'is not refused for its version' : "is refused as another version's";

    test(`a plan saved by ${own} ${expected}`, async () => {
      const world = upgradeWorld();
      const target = fixture(
        'version: 1\nowners:\n  acme:\n    defaults: { features: { wiki: false } }\n',
        world.owners,
      );
      writeFileSync(join(target.dir, 'saved-plan.json'), saved, 'utf8');

      const run = await target.run([
        'apply',
        '--plan',
        'saved-plan.json',
        '--yes',
        '--format',
        'json',
      ]);

      assert.equal(run.status, 2, run.stderr);
      const { error } = JSON.parse(run.stdout) as { error?: { code: string; message: string } };
      assert.deepEqual(run.writes, []);
      /** This configuration is not the one of the plan, which is refused for that or its age. */
      if (itsOwn) {
        assert.notEqual(error?.code, 'plan.octoform-version-mismatch', run.stdout);
        return;
      }
      assert.equal(error?.code, 'plan.octoform-version-mismatch', run.stdout);
      assert.ok(error.message.includes(`octoform ${own},`), error.message);
    });
  }
});
