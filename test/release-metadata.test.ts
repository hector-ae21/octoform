import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, relative, resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const script = pathToFileURL(resolve(process.cwd(), 'scripts/release-metadata.mjs')).href;
const {
  checkRelease,
  distTag,
  executablePath,
  imageTags,
  registryGitHead,
  registryVersions,
  releaseNotes,
} = (await import(script)) as ReleaseMetadata;

const changelog = [
  '# Changelog',
  '',
  '## [Unreleased]',
  '',
  '## [1.2.0] - 2026-03-04',
  '',
  '### Added',
  '',
  '- A newer thing.',
  '',
  '## [1.1.0] - 2026-02-03',
  '',
  '- A middle thing.',
  '',
  '## [1.0.0] - 2026-01-02',
  '',
  '- The first thing.',
  '',
].join('\n');

test('matching metadata has no problems', () => {
  assert.deepEqual(checkRelease(release('1.2.0', changelog)), []);
});

test('a checkout with carriage returns reads the same', () => {
  const windows = changelog.replaceAll('\n', '\r\n');
  assert.deepEqual(checkRelease(release('1.2.0', windows)), []);
  assert.equal(releaseNotes(windows, '1.2.0'), '### Added\n\n- A newer thing.');
});

test('a version that is not three numbers is a problem', () => {
  for (const version of ['1.2', 'v1.2.0', '1.2.0-rc.1', '01.2.0']) {
    assert.match(checkRelease(release(version, changelog)).join('\n'), /is not X\.Y\.Z/);
  }
});

test('a missing heading is a problem', () => {
  assert.match(checkRelease(release('2.0.0', changelog)).join('\n'), /no heading for 2\.0\.0/);
});

test('a version mentioned only in prose does not count as a heading', () => {
  const prose = `${changelog}\nSee [2.0.0] and ## [2.0.0] - 2026-04-05 later.\n`;
  assert.match(checkRelease(release('2.0.0', prose)).join('\n'), /no heading for 2\.0\.0/);
});

test('an undated or impossibly dated heading is a problem', () => {
  for (const heading of ['## [2.0.0]', '## [2.0.0] - soon', '## [2.0.0] - 2026-02-30']) {
    const source = `${heading}\n\n- Something.\n`;
    assert.match(checkRelease(release('2.0.0', source)).join('\n'), /valid date/);
  }
});

test('an empty section is a problem', () => {
  const source = '## [2.0.0] - 2026-04-05\n\n\n## [1.0.0] - 2026-01-02\n\n- The first thing.\n';
  assert.match(checkRelease(release('2.0.0', source)).join('\n'), /is empty/);
  assert.throws(() => releaseNotes(source, '2.0.0'), /is empty/);
});

test('a duplicated heading is a problem', () => {
  const source = `${changelog}\n## [1.2.0] - 2026-03-04\n\n- Again.\n`;
  assert.match(checkRelease(release('1.2.0', source)).join('\n'), /2 headings for 1\.2\.0/);
});

test('both lockfile versions must match the manifest', () => {
  const problems = checkRelease({
    manifest: { version: '1.2.0' },
    lock: { version: '1.1.0', packages: { '': { version: '1.0.0' } } },
    changelog,
  });
  assert.equal(problems.length, 2);
  assert.match(problems[0] ?? '', /package-lock\.json version is 1\.1\.0/);
  assert.match(problems[1] ?? '', /packages\[""\]\.version is 1\.0\.0/);
});

test('notes are extracted from the first and the last released section', () => {
  assert.equal(releaseNotes(changelog, '1.2.0'), '### Added\n\n- A newer thing.');
  assert.equal(releaseNotes(changelog, '1.0.0'), '- The first thing.');
});

test('a package the registry does not know has no versions', async () => {
  const run = answers({
    status: 1,
    stdout: JSON.stringify({ error: { code: 'E404' } }),
    stderr: 'npm error code E404',
  });
  assert.deepEqual(await registryVersions('@scope/name', { run, wait }), []);
  assert.equal(run.calls, 1);
});

test('a registry error fails after a bounded number of attempts', async () => {
  const run = answers({
    status: 1,
    stdout: JSON.stringify({ error: { code: 'ECONNREFUSED', summary: 'connect refused' } }),
    stderr: 'npm error code ECONNREFUSED',
  });
  await assert.rejects(registryVersions('@scope/name', { run, wait }), /connect refused/);
  assert.equal(run.calls, 3);
});

test('a command that cannot start fails with its reason', async () => {
  const run = answers({ status: null, stdout: '', stderr: '', error: new Error('spawn ENOENT') });
  await assert.rejects(registryVersions('@scope/name', { run, wait }), /spawn ENOENT/);
});

test('an answer that is not a list of versions fails', async () => {
  for (const stdout of ['', '<html>', '{}', 'null', '[1]', '["latest"]', '"latest"']) {
    const run = answers({ status: 0, stdout, stderr: '' });
    await assert.rejects(registryVersions('@scope/name', { run, wait }), /@scope\/name/, stdout);
  }
});

test('a transient failure is retried', async () => {
  const run = answers(
    { status: 1, stdout: '', stderr: 'npm error code ETIMEDOUT' },
    { status: 0, stdout: '["1.0.0"]', stderr: '' },
  );
  assert.deepEqual(await registryVersions('@scope/name', { run, wait }), ['1.0.0']);
});

test('a single published version may arrive unwrapped', async () => {
  const run = answers({ status: 0, stdout: '"1.0.0"', stderr: '' });
  assert.deepEqual(await registryVersions('@scope/name', { run, wait }), ['1.0.0']);
});

test('a name that is not a package name never reaches the command', async () => {
  const run = answers({ status: 0, stdout: '[]', stderr: '' });
  await assert.rejects(registryVersions('name; exit', { run, wait }), /package name/);
  assert.equal(run.calls, 0);
});

test('a published version is refused', () => {
  assert.throws(() => distTag('1.0.0', ['1.0.0', '1.1.0']), /already published/);
});

test('a version published from the released commit can be resumed', () => {
  const origin = { gitHead: 'abc', commit: 'abc' };
  assert.deepEqual(distTag('1.1.0', ['1.0.0', '1.1.0'], origin), {
    tag: 'latest',
    isHighest: true,
    published: true,
  });
  assert.deepEqual(distTag('0.5.1', ['0.5.1', '1.0.0'], origin), {
    tag: 'v0x',
    isHighest: false,
    published: true,
  });
});

test('a version published from another commit is refused', () => {
  const origin = { gitHead: 'abc', commit: 'def' };
  assert.throws(() => distTag('1.0.0', ['1.0.0'], origin), /already published/);
});

test('a published version without a recorded commit is refused', () => {
  for (const origin of [{ commit: 'abc' }, { gitHead: '', commit: '' }]) {
    assert.throws(() => distTag('1.0.0', ['1.0.0'], origin), /already published/);
  }
});

test('the recorded commit of a version is read from the registry', async () => {
  const recorded = answers({ status: 0, stdout: '"abc"\n', stderr: '' });
  assert.equal(await registryGitHead('@scope/name', '1.0.0', { run: recorded, wait }), 'abc');
  const absent = answers({ status: 0, stdout: '', stderr: '' });
  assert.equal(await registryGitHead('@scope/name', '1.0.0', { run: absent, wait }), undefined);
});

test('a registry error while reading the recorded commit fails', async () => {
  const run = answers({ status: 1, stdout: '', stderr: 'npm error code ETIMEDOUT' });
  await assert.rejects(registryGitHead('@scope/name', '1.0.0', { run, wait }), /ETIMEDOUT/);
  assert.equal(run.calls, 3);
});

test('the highest version overall is latest', () => {
  assert.deepEqual(distTag('1.10.0', ['1.9.0', '0.5.0']), {
    tag: 'latest',
    isHighest: true,
    published: false,
  });
  assert.deepEqual(distTag('0.1.0', []), { tag: 'latest', isHighest: true, published: false });
});

test('a patch on an older major gets that major tag', () => {
  assert.deepEqual(distTag('0.5.1', ['0.5.0', '1.0.0']), {
    tag: 'v0x',
    isHighest: false,
    published: false,
  });
});

test('prereleases are left out of the comparison', () => {
  assert.deepEqual(distTag('1.1.0', ['1.0.0', '2.0.0-rc.1', '1.0.0-beta+build.2']), {
    tag: 'latest',
    isHighest: true,
    published: false,
  });
});

test('an image takes the tags of the lines its version is the highest of', () => {
  const published = ['1.1.2', '1.2.0', '1.10.0', '2.0.0', '3.0.0-beta.1'];
  const cases: [string, string[]][] = [
    ['2.1.0', ['2.1.0', '2.1', '2', 'latest']],
    ['2.0.0', ['2.0.0', '2.0', '2', 'latest']],
    ['1.11.0', ['1.11.0', '1.11', '1']],
    ['1.2.1', ['1.2.1', '1.2']],
    ['1.1.1', ['1.1.1']],
  ];
  for (const [version, tags] of cases) assert.deepEqual(imageTags(version, published), tags);
});

test('a command is found only in the absolute folders of PATH', async () => {
  /** Beside the tests, so that a relative path to it exists on every drive layout. */
  const folder = await mkdtemp(resolve('.test-build', 'octoform-executable-'));
  try {
    const file = resolve(folder, 'tool.cmd');
    await writeFile(file, '');
    await chmod(file, 0o755);
    const relativeFolder = relative(process.cwd(), folder);
    assert.equal(executablePath('tool.cmd', ['', '.', folder].join(delimiter)), file);
    for (const path of ['', '.', relativeFolder]) {
      assert.throws(() => executablePath('tool.cmd', path), /not found in PATH/, path);
    }
    assert.throws(() => executablePath('package.json', '.'), /not found in PATH/);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

function release(version: string, source: string): Release {
  return {
    manifest: { version },
    lock: { version, packages: { '': { version } } },
    changelog: source,
  };
}

function answers(...results: CommandResult[]) {
  const run = Object.assign(
    () => {
      const result = results[Math.min(run.calls, results.length - 1)];
      assert.ok(result);
      run.calls += 1;
      return result;
    },
    { calls: 0 },
  );
  return run;
}

async function wait() {}

interface Release {
  manifest: { version: string };
  lock: { version: string; packages: Record<string, { version: string }> };
  changelog: string;
}

interface CommandResult {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: Error;
}

interface ReleaseMetadata {
  checkRelease(release: Release): string[];
  releaseNotes(changelog: string, version: string): string;
  executablePath(file: string, path?: string): string;
  imageTags(version: string, published: string[]): string[];
  registryVersions(
    name: string,
    options: { run: () => CommandResult; wait: () => Promise<void> },
  ): Promise<string[]>;
  registryGitHead(
    name: string,
    version: string,
    options: { run: () => CommandResult; wait: () => Promise<void> },
  ): Promise<string | undefined>;
  distTag(
    version: string,
    published: string[],
    origin?: { gitHead?: string; commit?: string },
  ): { tag: string; isHighest: boolean; published: boolean };
}
