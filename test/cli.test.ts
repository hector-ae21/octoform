import assert from 'node:assert/strict';
import { test } from 'node:test';
import { main, parseArgs } from '../src/cli.js';

/**
 * Exit codes, because they are an interface: a release job runs
 * `octoform --help` as a smoke test, and anything that shells out checks them.
 * A wrong one is invisible until something downstream refuses to continue —
 * which is exactly how the `--help` case below was found, in a release.
 *
 * Every case here returns before the CLI loads a configuration or builds an
 * API client, so none of them touch the disk or the network.
 */
async function exitCode(argv: string[]): Promise<number> {
  const log = console.log;
  console.log = () => {};
  try {
    return await main(argv);
  } finally {
    console.log = log;
  }
}

test('asking for help succeeds', async () => {
  assert.equal(await exitCode(['--help']), 0);
  assert.equal(await exitCode(['-h']), 0);
});

test('asking for help about a command also succeeds', async () => {
  assert.equal(await exitCode(['plan', '--help']), 0);
});

async function printed(argv: string[]): Promise<{ status: number; output: string }> {
  const log = console.log;
  const lines: unknown[][] = [];
  console.log = (...line: unknown[]) => {
    lines.push(line);
  };
  try {
    const status = await main(argv);
    return { status, output: lines.map((line) => line.join(' ')).join('\n') };
  } finally {
    console.log = log;
  }
}

test('no arguments at all prints what --help prints and succeeds', async () => {
  const bare = await printed([]);
  assert.equal(bare.status, 0);
  assert.ok(bare.output.length > 0);
  assert.deepEqual(bare, await printed(['--help']));
});

test('options without a command are still a usage error', async () => {
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal(await exitCode(['--format', 'json']), 2);
    assert.equal(await exitCode(['--config', 'octoform.yml']), 2);
  } finally {
    console.error = error;
  }
});

test('an unknown option is a usage error', async () => {
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal(await exitCode(['--nonsense']), 2);
  } finally {
    console.error = error;
  }
});

test('an option that needs a value and does not get one is rejected', () => {
  assert.throws(() => parseArgs(['plan', '--config']), /--config needs a value/);
});

test('the first bare word is the command and the second is its subcommand', () => {
  const args = parseArgs(['properties', 'sync']);
  assert.equal(args.command, 'properties');
  assert.equal(args.subcommand, 'sync');
});

test('a third bare word has nowhere to go and is rejected', () => {
  assert.throws(() => parseArgs(['properties', 'sync', 'extra']), /Unexpected argument/);
});

test('--strict is accepted and defaults to off', () => {
  assert.equal(parseArgs(['plan']).strict, false);
  assert.equal(parseArgs(['plan', '--strict']).strict, true);
});

test('--owner is repeatable and defaults to an empty selection', () => {
  assert.deepEqual(parseArgs(['plan']).owners, []);
  assert.deepEqual(parseArgs(['plan', '--owner', 'a', '--owner', 'b']).owners, ['a', 'b']);
});

test('--write is accepted and defaults to off', () => {
  assert.equal(parseArgs(['config', 'migrate']).write, false);
  assert.equal(parseArgs(['config', 'migrate', '--write']).write, true);
});

test('config validate needs a subcommand', async () => {
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal(await exitCode(['config']), 2);
    assert.equal(await exitCode(['config', 'nonsense']), 2);
  } finally {
    console.error = error;
  }
});

test('an option takes its value after "="', () => {
  const args = parseArgs(['plan', '--repo=r', '--config=a=b.yml', '--format=json', '--input=a=b']);
  assert.equal(args.repo, 'r');
  assert.equal(args.config, 'a=b.yml');
  assert.equal(args.format, 'json');
  assert.deepEqual(args.inputs, [['a', 'b']]);
  assert.deepEqual(args.flags, ['repo', 'config', 'format', 'input']);
});

test('an empty value after "=" is a missing one', () => {
  for (const option of ['--repo', '--description', '--value', '--format']) {
    assert.throws(() => parseArgs(['plan', `${option}=`]), {
      message: `${option} needs a value`,
      code: 'usage.missing-value',
    });
  }
});

test('an option without a value refuses one', () => {
  for (const option of ['--yes', '--allow-destructive', '--help', '--version', '--no-yaml-sync']) {
    assert.throws(() => parseArgs(['apply', `${option}=true`]), {
      message: `${option} takes no value`,
      code: 'usage.invalid-value',
    });
  }
  assert.throws(() => parseArgs(['plan', '--nonsense=1']), /Unknown option: --nonsense$/u);
});
