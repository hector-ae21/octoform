import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';

const verifier = resolve(process.cwd(), 'scripts/verify-workflows.mjs');

test('a piped command without pipefail fails the workflow policy', async () => {
  const result = await verify({ run: 'node report.mjs | tee report.txt' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /pipes a command without pipefail/);
});

test('pipefail enabled after the pipe does not count', async () => {
  const result = await verify({ run: 'node report.mjs | tee report.txt\nset -o pipefail' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /pipes a command without pipefail/);
});

test('the bash shell or an explicit pipefail allows a pipe', async () => {
  for (const step of [
    { run: 'node report.mjs | tee report.txt', shell: 'bash' },
    { run: 'set -euo pipefail\nnode report.mjs | tee report.txt' },
  ]) {
    const result = await verify(step);
    assert.equal(result.status, 0, result.stderr);
  }
});

test('a logical or and a commented pipe are not pipes', async () => {
  const result = await verify({ run: '# never a | b\ncat report.txt || echo none' });
  assert.equal(result.status, 0, result.stderr);
});

test('generated release notes fail the workflow policy', async () => {
  const result = await verify({ run: 'gh release create "$TAG" --generate-notes' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /must not generate release notes/);
});

async function verify(step: { run: string; shell?: string }) {
  const root = await mkdtemp(resolve(tmpdir(), 'octoform-workflow-policy-'));
  try {
    const directory = resolve(root, '.github', 'workflows');
    await mkdir(directory, { recursive: true });
    await writeFile(
      resolve(directory, 'example.yml'),
      JSON.stringify({
        permissions: {},
        concurrency: { group: 'example' },
        jobs: { example: { 'timeout-minutes': 1, permissions: {}, steps: [step] } },
      }),
    );
    return spawnSync(process.execPath, [verifier, root], { encoding: 'utf8' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
