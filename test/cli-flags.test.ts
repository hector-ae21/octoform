/**
 * An option that would be ignored is a usage error, as the CLI contract
 * declares it. Every case here returns before a configuration is read or a
 * client built.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { main } from '../src/cli.js';
import { CLI_CONTRACT } from '../src/cli-contract.js';
import type { CliOptionContract } from '../src/types/cli.js';

async function run(argv: string[]): Promise<{ status: number; stderr: string }> {
  const { log, error } = console;
  const lines: string[] = [];
  console.log = () => {};
  console.error = (line: string) => lines.push(line);
  try {
    return { status: await main(argv), stderr: lines.join('\n') };
  } finally {
    console.log = log;
    console.error = error;
  }
}

/** The option as typed, with a value it accepts when it takes one. */
function typed(option: CliOptionContract): string[] {
  const values: Record<string, string> = {
    concurrency: '1',
    'expires-in': '1',
    format: 'json',
    include: 'labels',
    input: 'a=b',
    run: '1',
    delivery: '1',
    to: 'existing_users',
    for: 'one_day',
    privacy: 'closed',
  };
  const flag = `--${option.id}`;
  return option.syntax.includes('<') ? [flag, values[option.id] ?? 'x'] : [flag];
}

const option = (id: string): CliOptionContract => {
  const found = CLI_CONTRACT.options.find((entry) => entry.id === id);
  assert.ok(found, `${id} is not a declared option`);
  return found;
};

test('every command refuses every option it does not declare', async () => {
  for (const command of CLI_CONTRACT.commands) {
    const name = command.path.join(' ');
    /** A command that takes a configuration is given one that does not exist. */
    const config = command.options.includes('config') ? ['--config', 'absent.yml'] : [];
    for (const entry of CLI_CONTRACT.options) {
      if (command.options.includes(entry.id)) continue;
      const result = await run([...command.path, ...config, ...typed(entry)]);
      assert.deepEqual(result, { status: 2, stderr: `${name} does not use --${entry.id}.` });
    }
  }
});

test('every option that would be ignored beside another form is refused', async () => {
  for (const command of CLI_CONTRACT.commands) {
    const name = command.path.join(' ');
    for (const [form, used] of Object.entries(command.forms ?? {})) {
      for (const id of command.options.filter((entry) => !used.includes(entry))) {
        const result = await run([...command.path, ...typed(option(form)), ...typed(option(id))]);
        assert.deepEqual(result, {
          status: 2,
          stderr: `${name} --${form} does not use --${id}.`,
        });
      }
    }
  }
});

test('an option that needs another one is refused without it', async () => {
  for (const command of CLI_CONTRACT.commands) {
    for (const [id, needed] of Object.entries(command.requires ?? {})) {
      const result = await run([...command.path, ...typed(option(id))]);
      assert.deepEqual(result, {
        status: 2,
        stderr: `${command.path.join(' ')} does not use --${id} without --${needed}.`,
      });
    }
  }
});

test('--help always works', async () => {
  for (const command of CLI_CONTRACT.commands) {
    const all = CLI_CONTRACT.options.filter((entry) => entry.id !== 'help').flatMap(typed);
    assert.equal((await run([...command.path, ...all, '--help'])).status, 0);
  }
});

test('the usage of a command names exactly the options it declares', () => {
  for (const command of CLI_CONTRACT.commands) {
    const named = new Set([...command.usage.matchAll(/--([a-z-]+)/g)].map((match) => match[1]));
    assert.deepEqual(
      [...named].sort(),
      command.options.filter((entry) => entry !== 'help').sort(),
      command.path.join(' '),
    );
  }
});
