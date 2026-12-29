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

test('the publishing job cannot install or run dependencies', async () => {
  for (const run of [
    'npm ci --ignore-scripts',
    'npm install',
    'npm i left-pad',
    'npm run build',
    'echo start && npm ci',
    'npm install --global --ignore-scripts npm@latest',
    'npm install --global --ignore-scripts npm@11.19.0 left-pad',
  ]) {
    const result = await verifyRelease({ publish: publisher(run) });
    assert.equal(result.status, 1, run);
    assert.match(result.stderr, /a job with id-token: write must not run/, run);
  }
});

test('publishing must ignore lifecycle scripts', async () => {
  for (const run of ['npm publish --provenance', 'npm publish --dry-run']) {
    const result = await verifyRelease({ publish: publisher(run) });
    assert.equal(result.status, 1, run);
    assert.match(result.stderr, /npm publish must use --ignore-scripts/, run);
  }
});

test('the publishing job may upgrade npm and publish without scripts', async () => {
  const result = await verifyRelease({
    build: job({ contents: 'read' }, 'npm ci --ignore-scripts\nnpm run build'),
    publish: publisher(
      'npm install --global --ignore-scripts npm@11.19.0\nnpm publish --ignore-scripts --provenance',
    ),
  });
  assert.equal(result.status, 0, result.stderr);
});

test('only one release job may request an identity token', async () => {
  const result = await verifyRelease({
    publish: publisher('npm --version'),
    other: publisher('npm --version'),
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /exactly one job must have id-token: write/);
});

test('a release job that can write contents cannot install dependencies', async () => {
  const result = await verifyRelease({
    build: job({ contents: 'write' }, 'npm ci --ignore-scripts'),
    publish: publisher('npm --version'),
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /a job with contents: write must not run/);
});

test('a release job that can write packages cannot install dependencies', async () => {
  const result = await verifyRelease({
    build: job({ packages: 'write' }, 'npm ci --ignore-scripts'),
    publish: publisher('npm --version'),
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /a job with packages: write must not run/);
});

test('a job may call a pinned workflow that only reads and receives no secrets', async () => {
  const uses = `owner/repository/.github/workflows/check.yml@${'a'.repeat(40)}`;
  const call = { uses, permissions: { contents: 'read' } };
  const accepted = await verifyWorkflow('docs.yml', { docs: call });
  assert.equal(accepted.status, 0, accepted.stderr);
  const cases: [object, RegExp][] = [
    [{ ...call, uses: uses.replace(/@.*/, '@main') }, /must use a complete commit SHA/],
    [{ ...call, steps: [] }, /must not have steps/],
    [{ uses }, /permissions must be an explicit mapping/],
    [{ ...call, permissions: { contents: 'write' } }, /may only read/],
    [{ ...call, secrets: 'inherit' }, /must not pass secrets/],
  ];
  for (const [rejected, expected] of cases) {
    const result = await verifyWorkflow('docs.yml', { docs: rejected });
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
  }
});

function job(permissions: Record<string, string>, run: string) {
  return { 'timeout-minutes': 1, permissions, steps: [{ run }] };
}

function publisher(run: string) {
  return job({ contents: 'write', 'id-token': 'write' }, run);
}

function verifyRelease(jobs: Record<string, ReturnType<typeof job>>) {
  return verifyWorkflow('release.yml', jobs);
}

function verify(step: { run: string; shell?: string }) {
  return verifyWorkflow('example.yml', {
    example: { 'timeout-minutes': 1, permissions: {}, steps: [step] },
  });
}

async function verifyWorkflow(name: string, jobs: object) {
  const root = await mkdtemp(resolve(tmpdir(), 'octoform-workflow-policy-'));
  try {
    const directory = resolve(root, '.github', 'workflows');
    await mkdir(directory, { recursive: true });
    await writeFile(
      resolve(directory, name),
      JSON.stringify({ permissions: {}, concurrency: { group: 'example' }, jobs }),
    );
    return spawnSync(process.execPath, [verifier, root], { encoding: 'utf8' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
