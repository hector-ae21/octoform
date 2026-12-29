import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executableTarget, tar } from './executable-target.mjs';

/** Distributions as they are published, with no library added. */
const systems = [
  'debian:12-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c',
  'ubuntu:22.04@sha256:f8094bc50f643efc04935a4bc01e4050c7e117cfaefc6653c8215aa876f7762f',
  'fedora:45@sha256:a7d72ba2745b100a3351087472e5ee7b2450af7cf331e7673007e3817612839c',
];

const policy =
  'version: 1\nowner: my-account\ndefaults:\n  merge:\n    delete_branch_on_merge: true\n';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const [command] = Object.keys(manifest.bin);
const archive = resolve(
  process.argv[2] ?? join(root, 'build', 'executables', executableTarget(manifest).archive),
);
const workspace = await mkdtemp(join(tmpdir(), `${command}-linux-`));

try {
  const extraction = spawnSync(tar, ['-xzf', archive, '-C', workspace], { encoding: 'utf8' });
  assert.equal(extraction.status, 0, extraction.stderr || String(extraction.error));
  await writeFile(join(workspace, 'correct.yml'), policy);
  await chmod(join(workspace, 'correct.yml'), 0o644);
  await chmod(workspace, 0o755);

  for (const system of systems) {
    assert.equal(run(system, '--version'), manifest.version);
    run(system, 'config', 'validate', '--config', 'correct.yml');
    console.log(`Verified ${command} on ${system.split('@')[0]}.`);
  }
} finally {
  await rm(workspace, { recursive: true, force: true });
}

function run(system, ...args) {
  const result = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '--network',
      'none',
      '--volume',
      `${workspace}:/work:ro`,
      '--workdir',
      '/work',
      system,
      `./${command}`,
      ...args,
    ],
    { encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${system}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
