import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs, {
  chmodSync,
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { migrateConfig, validateConfig } from '../src/commands/config.js';
import { ConfigError, loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';

const dir = mkdtempSync(join(tmpdir(), 'octoform-config-command-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function write(name: string, content: string): string {
  const path = join(dir, name);
  writeFileSync(path, content, 'utf8');
  return path;
}

function silently<T>(run: () => T): T {
  const log = console.log;
  const error = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    return run();
  } finally {
    console.log = log;
    console.error = error;
  }
}

test('validateConfig succeeds for a well-formed file and touches nothing on disk', () => {
  const path = write('valid.yml', 'owner: my-account\ndefaults: {}\n');
  assert.equal(
    silently(() => validateConfig(path)),
    0,
  );
});

test('validateConfig surfaces the same errors loadConfig would raise', () => {
  const path = write('invalid.yml', 'defaults: {}\n');
  assert.throws(() => silently(() => validateConfig(path)), ConfigError);
});

test('migrateConfig without --write leaves the file untouched', () => {
  const path = write('preview.yml', 'owner: my-account\ndefaults: {}\n');
  const before = readFileSync(path, 'utf8');

  assert.equal(
    silently(() => migrateConfig(path)),
    0,
  );
  assert.equal(readFileSync(path, 'utf8'), before);
});

test('migrateConfig --write rewrites the file in place', () => {
  const path = write('write-me.yml', 'owner: my-account\ndefaults: {}\n');

  assert.equal(
    silently(() => migrateConfig(path, { write: true })),
    0,
  );
  const after = readFileSync(path, 'utf8');
  assert.match(after, /version: 1/);
  assert.match(after, /owners:\n\s+my-account:/);
});

test('migrateConfig rejects a file that is already migrated', () => {
  const path = write('already.yml', 'version: 1\nowners:\n  a: {}\n');
  assert.throws(() => silently(() => migrateConfig(path)), /already declares "owners"/);
});

test('migrateConfig moves an import that would otherwise be stranded', () => {
  const importPath = write(
    'stranded-import.yml',
    '# Overrides.\nrepos:\n  svc:\n    merge:\n      allow_squash: true\n',
  );
  const path = write('stranded.yml', 'owner: my-account\nimports:\n  - stranded-import.yml\n');

  assert.equal(
    silently(() => migrateConfig(path, { write: true })),
    0,
  );

  const converted = readFileSync(importPath, 'utf8');
  assert.match(converted, /owners:\n\s+my-account:/u, 'the account comes from the root file');
  assert.match(converted, /repos:/u);
  assert.match(converted, /# Overrides\./u, 'comments survive the move');
  assert.doesNotMatch(converted, /^repos:/mu, 'nothing is left binding a bare repository name');
});

test('the configuration a multi-file migration produces still loads', () => {
  write('roundtrip-import.yml', 'repos:\n  svc:\n    merge:\n      allow_squash: true\n');
  const path = write('roundtrip.yml', 'owner: my-account\nimports:\n  - roundtrip-import.yml\n');

  silently(() => migrateConfig(path, { write: true }));

  const config = loadConfig(path);
  assert.equal(config.owners.length, 1);
  assert.deepEqual(config.owners[0]?.repos?.svc, { merge: { allow_squash: true } });
});

test('migrateConfig still migrates when imports keep repositories out of their root', () => {
  write('scoped-import.yml', 'types:\n  lib:\n    merge:\n      allow_squash: true\n');
  const path = write('scoped.yml', 'owner: my-account\nimports:\n  - scoped-import.yml\n');

  assert.equal(
    silently(() => migrateConfig(path)),
    0,
  );
});

test('a dirty file anywhere in the set stops the whole migration', () => {
  const repo = mkdtempSync(join(tmpdir(), 'octoform-migrate-git-'));
  after(() => rmSync(repo, { recursive: true, force: true }));
  const run = (...args: string[]): void => {
    execFileSync('git', args, { cwd: repo, stdio: ['ignore', 'ignore', 'ignore'] });
  };
  run('init');
  run('config', 'user.email', 'test@example.invalid');
  run('config', 'user.name', 'Test');

  const root = join(repo, 'octoform.yml');
  const imported = join(repo, 'overrides.yml');
  writeFileSync(root, 'owner: my-account\nimports:\n  - overrides.yml\n', 'utf8');
  writeFileSync(imported, 'repos:\n  svc:\n    merge:\n      allow_squash: true\n', 'utf8');
  run('add', '.');
  run('commit', '-m', 'initial');

  // Only the import is dirty. The root is clean and would have been written.
  writeFileSync(imported, 'repos:\n  svc:\n    merge:\n      allow_squash: false\n', 'utf8');
  const rootBefore = readFileSync(root, 'utf8');

  assert.throws(
    () => silently(() => migrateConfig(root, { write: true })),
    (error: unknown) => error instanceof ConfigError && /Nothing was written/.test(error.message),
  );
  assert.equal(
    readFileSync(root, 'utf8'),
    rootBefore,
    'the clean root must not be converted while an import cannot be',
  );
});

test(
  'a git.exe beside the configuration is not the one asked about uncommitted changes',
  { skip: process.platform !== 'win32' },
  (context) => {
    const repo = mkdtempSync(join(tmpdir(), 'octoform-migrate-planted-'));
    const kept = process.env.NoDefaultCurrentDirectoryInExePath;
    delete process.env.NoDefaultCurrentDirectoryInExePath;
    context.after(() => {
      if (kept !== undefined) process.env.NoDefaultCurrentDirectoryInExePath = kept;
      rmSync(repo, { recursive: true, force: true });
    });
    const run = (...args: string[]): void => {
      execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
    };
    const root = join(repo, 'octoform.yml');
    run('init');
    run('config', 'user.email', 'test@example.invalid');
    run('config', 'user.name', 'Test');
    writeFileSync(root, 'owner: my-account\n', 'utf8');
    run('add', '.');
    run('commit', '-m', 'initial');
    writeFileSync(root, 'owner: another-account\n', 'utf8');
    copyFileSync(
      join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'whoami.exe'),
      join(repo, 'git.exe'),
    );

    assert.throws(
      () => silently(() => migrateConfig(root, { write: true })),
      (error: unknown) => error instanceof ConfigError && /Nothing was written/.test(error.message),
    );
  },
);

test('inspect config prints each selected owner under its name with the resolved configuration, and asks GitHub nothing', async () => {
  const target = fixture(
    'version: 1\ndefaults: { features: { wiki: false } }\nowners:\n  acme:\n  globex:\n',
    {},
  );

  const run = await target.run(['inspect', 'config']);

  assert.equal(run.status, 0, run.stderr);
  const printed = run.stdout.split(/^=== (.+) ===$/mu);
  assert.deepEqual([printed[1], printed[3]], ['acme', 'globex']);
  for (const [owner, resolved] of [
    ['acme', printed[2]],
    ['globex', printed[4]],
  ]) {
    assert.partialDeepStrictEqual(JSON.parse(resolved ?? ''), {
      owner,
      defaults: { features: { wiki: false } },
    });
  }
  assert.deepEqual(run.requests, []);
});

test('uncommitted changes are seen when the configuration is named by a relative path', (context) => {
  const repo = mkdtempSync(join(tmpdir(), 'octoform-migrate-relative-'));
  const from = process.cwd();
  context.after(() => {
    process.chdir(from);
    rmSync(repo, { recursive: true, force: true });
  });
  const run = (...args: string[]): void => {
    execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
  };
  run('init');
  run('config', 'user.email', 'test@example.invalid');
  run('config', 'user.name', 'Test');
  mkdirSync(join(repo, 'config'));
  const root = join(repo, 'config', 'octoform.yml');
  writeFileSync(root, 'owner: my-account\n', 'utf8');
  run('add', '.');
  run('commit', '-m', 'initial');
  writeFileSync(root, 'owner: my-account\n# uncommitted\n', 'utf8');
  process.chdir(repo);

  assert.throws(
    () => silently(() => migrateConfig('config/octoform.yml', { write: true })),
    (error: unknown) => error instanceof ConfigError && /Nothing was written/.test(error.message),
  );
  assert.equal(readFileSync(root, 'utf8'), 'owner: my-account\n# uncommitted\n');
});

/** A root and an import that both have to be converted. */
function pair(name: string): { paths: string[]; before: () => string[] } {
  const imported = write(`${name}-import.yml`, 'repos:\n  svc: {}\n');
  const root = write(`${name}.yml`, `owner: my-account\nimports:\n  - ${name}-import.yml\n`);
  const contents = (): string[] => [root, imported].map((path) => readFileSync(path, 'utf8'));
  const original = contents();
  return { paths: [root, imported], before: () => original };
}

const notWritten =
  (named: RegExp) =>
  (error: unknown): boolean =>
    error instanceof ConfigError &&
    error.code === 'config.not-written' &&
    named.test(error.message);

test(
  'a read-only import stops the migration before anything is written',
  { skip: process.getuid?.() === 0 },
  (context) => {
    const { paths, before } = pair('locked');
    const [root = '', imported = ''] = paths;
    chmodSync(imported, 0o444);
    context.after(() => chmodSync(imported, 0o666));

    assert.throws(
      () => silently(() => migrateConfig(root, { write: true })),
      notWritten(/locked-import\.yml.*read-only/u),
    );
    assert.deepEqual(
      paths.map((path) => readFileSync(path, 'utf8')),
      before(),
    );
  },
);

test('a write that fails puts back the files already written', (context) => {
  const { paths, before } = pair('half');
  const [root = ''] = paths;
  const rename = fs.renameSync;
  const restore = (): void => {
    fs.renameSync = rename;
    syncBuiltinESMExports();
  };
  context.after(restore);
  let renames = 0;
  fs.renameSync = (from, to) => {
    renames += 1;
    if (renames === 2) throw new Error('rename refused');
    rename(from, to);
  };
  syncBuiltinESMExports();

  assert.throws(
    () => silently(() => migrateConfig(root, { write: true })),
    notWritten(/half-import\.yml.*rename refused/u),
  );
  assert.deepEqual(
    paths.map((path) => readFileSync(path, 'utf8')),
    before(),
  );
});

test(
  'config migrate that cannot write exits as a failure with its code',
  { skip: process.getuid?.() === 0 },
  async (context) => {
    const target = fixture('owner: my-account\n', {});
    const root = join(target.dir, 'octoform.yml');
    chmodSync(root, 0o444);
    context.after(() => chmodSync(root, 0o666));

    const run = await target.run(['config', 'migrate', '--write', '--format', 'json']);

    assert.equal(run.status, 5, run.stderr);
    assert.partialDeepStrictEqual(JSON.parse(run.stdout), {
      error: { code: 'config.not-written' },
    });
    assert.match(run.stderr, /octoform\.yml could not be written/u);
    assert.doesNotMatch(run.stderr, /unexpected/u);
  },
);

test('migrateConfig --write replaces the target of a symbolic link and keeps the link', (context) => {
  const target = write('linked-target.yml', 'owner: my-account\n');
  const link = join(dir, 'linked.yml');
  try {
    symlinkSync(target, link, 'file');
  } catch {
    context.skip('this system does not let the test create links');
    return;
  }

  silently(() => migrateConfig(link, { write: true }));

  assert.ok(lstatSync(link).isSymbolicLink());
  assert.match(readFileSync(target, 'utf8'), /owners:/u);
});

test('an import reached through two paths is converted once', () => {
  mkdirSync(join(dir, 'shared'));
  const shared = write(join('shared', 'repos.yml'), 'repos:\n  svc: {}\n');
  symlinkSync(join(dir, 'shared'), join(dir, 'alias'), 'junction');
  const root = write(
    'twice.yml',
    'owner: my-account\nimports:\n  - shared/repos.yml\n  - alias/repos.yml\n',
  );

  silently(() => migrateConfig(root, { write: true }));

  assert.match(readFileSync(shared, 'utf8'), /^owners:/u);
  assert.equal(loadConfig(root).owners.length, 1);
});

/** A committed single-owner configuration in a new repository. */
function committed(context: TestContext): { repo: string; root: string } {
  const repo = mkdtempSync(join(tmpdir(), 'octoform-migrate-check-'));
  context.after(() => rmSync(repo, { recursive: true, force: true }));
  const run = (...args: string[]): void => {
    execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
  };
  run('init');
  run('config', 'user.email', 'test@example.invalid');
  run('config', 'user.name', 'Test');
  const root = join(repo, 'octoform.yml');
  writeFileSync(root, 'owner: my-account\n', 'utf8');
  run('add', '.');
  run('commit', '-m', 'initial');
  return { repo, root };
}

/** Set environment variables until the test ends. */
function environment(context: TestContext, values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) {
    const kept = process.env[name];
    process.env[name] = value;
    context.after(() => {
      if (kept === undefined) delete process.env[name];
      else process.env[name] = kept;
    });
  }
}

/** Assert that writing is refused, naming `reason` when given, and that the file is untouched. */
function refused(root: string, reason = /(?:)/u): void {
  assert.throws(
    () => silently(() => migrateConfig(root, { write: true })),
    (error: unknown) =>
      error instanceof ConfigError &&
      error.code === 'run.refused' &&
      /could not be checked for uncommitted changes/u.test(error.message) &&
      reason.test(error.message) &&
      /Nothing was written.*without --write/u.test(error.message),
  );
  assert.equal(readFileSync(root, 'utf8'), 'owner: my-account\n');
}

test('a committed file is written', (context) => {
  const { root } = committed(context);

  silently(() => migrateConfig(root, { write: true }));

  assert.match(readFileSync(root, 'utf8'), /owners:/u);
});

test('writing is refused when git is not installed', (context) => {
  const { repo, root } = committed(context);
  environment(context, { PATH: join(repo, 'no-such-folder') });

  refused(root, /git was not found/u);
});

test('writing is refused when git does not trust the owner of the repository', (context) => {
  const { repo, root } = committed(context);
  const settings = join(repo, 'global.gitconfig');
  writeFileSync(settings, '', 'utf8');
  environment(context, {
    GIT_TEST_ASSUME_DIFFERENT_OWNER: '1',
    GIT_CONFIG_GLOBAL: settings,
    GIT_CONFIG_NOSYSTEM: '1',
  });

  refused(root);
});

test('writing is refused when git fails', (context) => {
  const { repo, root } = committed(context);
  writeFileSync(join(repo, '.git', 'config'), '[', 'utf8');

  refused(root);
});

test('writing is refused when the working tree points to a repository that is not there', (context) => {
  const { repo, root } = committed(context);
  rmSync(join(repo, '.git'), { recursive: true, force: true });
  writeFileSync(join(repo, '.git'), 'gitdir: absent\n', 'utf8');

  refused(root);
});

test('a file outside a git working tree is written, and said to be unchecked', (context) => {
  const folder = mkdtempSync(join(tmpdir(), 'octoform-migrate-outside-'));
  context.after(() => rmSync(folder, { recursive: true, force: true }));
  environment(context, { GIT_CEILING_DIRECTORIES: tmpdir() });
  const root = join(folder, 'octoform.yml');
  writeFileSync(root, 'owner: my-account\n', 'utf8');
  const said: string[] = [];
  context.mock.method(console, 'log', (line: string) => said.push(line));

  migrateConfig(root, { write: true });

  assert.match(readFileSync(root, 'utf8'), /owners:/u);
  assert.match(said.join('\n'), /Not inside a git working tree/u);
});

test('config migrate that cannot check the file exits as a refused operation', async (context) => {
  const target = fixture('owner: my-account\n', {});
  const root = join(target.dir, 'octoform.yml');
  environment(context, { PATH: join(target.dir, 'no-such-folder') });

  const run = await target.run(['config', 'migrate', '--write', '--format', 'json']);

  assert.equal(run.status, 2, run.stderr);
  assert.partialDeepStrictEqual(JSON.parse(run.stdout), { error: { code: 'run.refused' } });
  assert.equal(readFileSync(root, 'utf8'), 'owner: my-account\n');
});
