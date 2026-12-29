import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executableTarget, tar } from './executable-target.mjs';
import { applySecret, SECRET } from './fake-github.mjs';
import { secretKeys } from './opened-secret.mjs';

const correct =
  'version: 1\nowner: my-account\ndefaults:\n  merge:\n    delete_branch_on_merge: true\n';
const wrong = 'version: 1\nunknown: true\n';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const target = executableTarget(manifest);
const workspace = await mkdtemp(join(tmpdir(), `${target.command}-verify-`));

try {
  const unpacked = join(workspace, 'unpacked');
  const emptyPath = join(workspace, 'path');
  await mkdir(unpacked);
  await mkdir(emptyPath);
  const archive = join(root, 'build', 'executables', target.archive);
  const extraction = spawnSync(tar, ['-xf', archive, '-C', unpacked], { encoding: 'utf8' });
  assert.equal(extraction.status, 0, extraction.stderr || String(extraction.error));

  assert.deepEqual(
    (await readdir(unpacked)).sort(),
    [target.executable, 'LICENSE', 'THIRD_PARTY_LICENSES'].sort(),
  );
  assert.equal(
    await readFile(join(unpacked, 'LICENSE'), 'utf8'),
    await readFile(join(root, 'LICENSE'), 'utf8'),
  );
  const licenses = await readFile(join(unpacked, 'THIRD_PARTY_LICENSES'), 'utf8');
  for (const title of ['Node.js', ...Object.keys(manifest.dependencies)]) {
    assert.ok(licenses.includes(`\n${title} `), `THIRD_PARTY_LICENSES lacks ${title}`);
  }

  await writeFile(join(workspace, 'correct.yml'), correct);
  await writeFile(join(workspace, 'wrong.yml'), wrong);

  const env = {
    PATH: emptyPath,
    NODE_OPTIONS: '--require=/no-such-preload.js',
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
  };
  const executable = (...args) => run(join(unpacked, target.executable), args, env);
  const script = (...args) =>
    run(process.execPath, [join(root, 'bin', `${target.command}.js`), ...args], {
      ...env,
      NODE_OPTIONS: '',
    });

  assert.deepEqual(executable('--version'), { status: 0, stdout: `${manifest.version}\n` });
  const help = executable('--help');
  assert.equal(help.status, 0);
  assert.deepEqual(help, script('--help'));
  assert.deepEqual(executable(), help);
  assert.deepEqual(script(), help);

  const valid = executable('config', 'validate', '--config', 'correct.yml');
  assert.equal(valid.status, 0, valid.stdout);
  const invalid = executable('config', 'validate', '--config', 'wrong.yml');
  assert.equal(invalid.status, 2, invalid.stdout);

  for (const file of ['correct.yml', 'wrong.yml']) {
    const args = ['config', 'validate', '--config', file, '--format', 'json'];
    const done = executable(...args);
    assert.equal(JSON.parse(done.stdout).octoformVersion, manifest.version);
    assert.deepEqual(done, script(...args));
  }

  const keys = await secretKeys();
  const applied = await applySecret([join(unpacked, target.executable)], keys.publicKey, env);
  assert.equal(applied.status, 0, `${applied.output}\n${applied.unknown.join('\n')}`);
  assert.equal(keys.open(applied.sealed), SECRET);

  console.log(`Verified ${target.archive}.`);
} finally {
  await rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}

function run(command, args, env) {
  const result = spawnSync(command, args, { cwd: workspace, env, encoding: 'utf8' });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout };
}
