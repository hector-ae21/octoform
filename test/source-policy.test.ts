import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';

const verifier = resolve(process.cwd(), 'scripts/verify-source-policy.mjs');

test('valid TSDoc comments pass the source policy', async () => {
  const result = await verify({
    'src/example.ts': '/** A supported value. */\nexport const value = 1;\n',
  });
  assert.equal(result.status, 0, result.stderr);
});

test('line comments fail the source policy', async () => {
  const result = await verify({ 'src/example.ts': '// narrative\nexport const value = 1;\n' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /only TSDoc block comments are permitted/);
});

test('invalid TSDoc syntax fails the source policy', async () => {
  const result = await verify({
    'src/example.ts': '/** A value > another value. */\nexport const value = 1;\n',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /character should be escaped/);
});

test('private planning references fail the source policy', async () => {
  const marker = ['.codex', 'proposal', 'TASKS.md'].join('/');
  const result = await verify({ 'README.md': `Internal details: ${marker}\n` });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /references private planning material/);
});

for (const [path, content] of [
  ['src/example.ts', "export const value = 'the organisation itself';\n"],
  ['README.md', 'Its behaviour is documented.\n'],
  ['reference/example.json', '{ "description": "First.\\nOrganisation roles." }\n'],
] as const) {
  test(`British spelling in ${path} fails the source policy`, async () => {
    const result = await verify({ [path]: content });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /British spelling/);
  });
}

test('history and identifiers keep their spelling', async () => {
  const result = await verify({
    'CHANGELOG.md': 'Organisation roles.\n',
    'reference/example.json': '{ "name": "unmodelledParameters" }\n',
  });
  assert.equal(result.status, 0, result.stderr);
});

for (const [path, specifier] of [
  ['src/resources/labels/apply.ts', '../../operations/runs.js'],
  ['src/core/plan.ts', '../operations/operation.js'],
  ['src/commands/execute.ts', '../operations/members.js'],
  ['src/github/apply.ts', '../operations/workflows.js'],
  ['src/operations/runs.ts', '../commands/execute.js'],
  ['src/operations/runs.ts', '../resources/engine.js'],
] as const) {
  test(`${path} importing ${specifier} fails the source policy`, async () => {
    const result = await verify({ [path]: `export * from '${specifier}';\n` });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /do not import/);
  });
}

for (const [path, specifier] of [
  ['src/commands/plan.ts', './edit.js'],
  ['src/commands/apply-plan.ts', '../config/edit/write.js'],
  ['src/resources/labels/apply.ts', '../../commands/edit.js'],
  ['src/core/plan.ts', '../config/edit/write.js'],
] as const) {
  test(`${path} importing ${specifier} fails the source policy`, async () => {
    const result = await verify({ [path]: `export * from '${specifier}';\n` });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /do not write the configuration/);
  });
}

test('the command line may import an operation', async () => {
  const result = await verify({ 'src/cli/online.ts': "import '../operations/runs.js';\n" });
  assert.equal(result.status, 0, result.stderr);
});

test('an operation reached through another module fails the source policy', async () => {
  const result = await verify({
    'src/core/plan.ts': "export * from '../report/shared.js';\n",
    'src/report/shared.ts': "export * from './more.js';\n",
    'src/report/more.ts': "export * from '../operations/runs.js';\n",
    'src/operations/runs.ts': 'export const value = 1;\n',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /through src\/report\/shared\.ts and src\/report\/more\.ts/);
});

async function verify(contents: Record<string, string>) {
  const root = await mkdtemp(resolve(tmpdir(), 'octoform-source-policy-'));
  try {
    for (const [path, content] of Object.entries(contents)) {
      const target = resolve(root, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content, 'utf8');
    }
    return spawnSync(process.execPath, [verifier, root], { encoding: 'utf8' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
