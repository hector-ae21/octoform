import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECRET } from './fake-github.mjs';
import { secretKeys } from './opened-secret.mjs';

const policy =
  'version: 1\nowner: my-account\ndefaults:\n  merge:\n    delete_branch_on_merge: true\n';

const image = process.argv[2];
if (!image) throw new Error('Usage: node scripts/verify-image.mjs <image>');
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const { version, bin } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const [command] = Object.keys(bin);
const workspace = await mkdtemp(join(tmpdir(), `${command}-image-`));

try {
  await writeFile(join(workspace, `${command}.yml`), policy);
  await chmod(join(workspace, `${command}.yml`), 0o644);
  await chmod(workspace, 0o755);

  assert.equal(docker(image, '--version'), version);
  assert.notEqual(docker('--entrypoint', 'id', image, '-u'), '0', 'the image runs as root');
  docker('--volume', `${workspace}:/work:ro`, image, 'config', 'validate');
  assert.equal(docker('--entrypoint', '', image, 'sh', '-c', `${command} --version`), version);

  const keys = await secretKeys();
  const applied = JSON.parse(
    docker(
      '--network',
      'none',
      '--volume',
      `${join(root, 'scripts')}:/verify:ro`,
      '--entrypoint',
      'node',
      image,
      '/verify/fake-github.mjs',
      keys.publicKey,
      command,
    ),
  );
  assert.equal(applied.status, 0, `${applied.output}\n${applied.unknown.join('\n')}`);
  assert.equal(keys.open(applied.sealed), SECRET);

  console.log(`Verified ${image}.`);
} finally {
  await rm(workspace, { recursive: true, force: true });
}

function docker(...args) {
  const result = spawnSync('docker', ['run', '--rm', ...args], { encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}
