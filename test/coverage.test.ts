/** The coverage floor, checked over made-up reports, and the CI job that runs it. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';

const script = resolve('scripts/check-coverage.mjs');
const FLOOR = { lines: 90, branches: 80, functions: 90 };

/** A project of one running module and one of types, and a report on the first. */
function check(
  covered: Partial<typeof FLOOR>,
  { reported = true, actions = false, floor = FLOOR } = {},
) {
  const root = mkdtempSync(join(tmpdir(), 'octoform-coverage-'));
  for (const folder of ['src', '.test-build/src'])
    mkdirSync(join(root, folder), { recursive: true });
  for (const [name, compiled] of [
    ['run', 'export const run = () => 1;\n'],
    ['types', "/** Types. */\nexport * from './run.js';\nexport {};\n"],
  ]) {
    writeFileSync(join(root, 'src', `${name}.ts`), '');
    writeFileSync(join(root, '.test-build/src', `${name}.js`), compiled ?? '');
  }
  const measured = { ...FLOOR, ...covered };
  const file = {
    path: join(root, 'src', 'run.ts'),
    totalLineCount: 100,
    coveredLineCount: measured.lines,
    totalBranchCount: 100,
    coveredBranchCount: measured.branches,
    totalFunctionCount: 100,
    coveredFunctionCount: measured.functions,
  };
  writeFileSync(join(root, 'report.json'), JSON.stringify({ files: reported ? [file] : [] }));
  writeFileSync(join(root, 'floor.json'), JSON.stringify(floor));
  return spawnSync(
    process.execPath,
    [script, join(root, 'report.json'), '--root', root, '--floor', join(root, 'floor.json')],
    { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: String(actions) } },
  );
}

test('coverage at the floor, or less than two points above it, passes', () => {
  for (const covered of [{}, { lines: 91, branches: 81, functions: 91 }]) {
    const result = check(covered);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /src\/run\.ts/);
    assert.match(result.stdout, /all files/);
    assert.doesNotMatch(result.stdout, /Raise the floor/);
  }
});

for (const metric of ['lines', 'branches', 'functions'] as const) {
  test(`${metric} under the floor fail`, () => {
    const result = check({ [metric]: FLOOR[metric] - 1 });
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`${metric} coverage is .* under the floor`));
  });

  test(`${metric} two points above the floor advise raising it, and pass`, () => {
    const advice = `${metric} coverage is .* Raise the floor to ${FLOOR[metric] + 2}`;
    for (const [actions, prefix] of [
      [false, '^'],
      [true, '^::notice::'],
    ] as const) {
      const result = check({ [metric]: FLOOR[metric] + 2 }, { actions });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, new RegExp(prefix + advice, 'm'));
    }
  });
}

test('a floor that is not a whole number fails', () => {
  const result = check({}, { floor: { ...FLOOR, lines: 89.5 } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /floor for lines must be a whole percentage/);
});

test('a source file that no test loads fails, and a module of types does not', () => {
  const result = check({}, { reported: false });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No test loads src\/run\.ts/);
  assert.doesNotMatch(result.stderr, /types\.ts/);
});

test('CI complete fails when the coverage job does', () => {
  const workflow = parse(readFileSync('.github/workflows/ci.yml', 'utf8')) as {
    jobs: Record<string, { needs?: string[]; steps: Array<{ run?: string }> }>;
  };
  assert.ok(workflow.jobs.coverage?.steps.some((step) => step.run === 'npm run coverage'));
  assert.ok(workflow.jobs.verify?.needs?.includes('coverage'));
  assert.match(
    workflow.jobs.verify?.steps.map((step) => step.run).join('\n') ?? '',
    /needs\.coverage\.result \}\}" != "success"/,
  );
});
