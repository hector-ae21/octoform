/** A configuration and a fake GitHub on disk, and the CLI spawned against them. */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UNEXPECTED_ROUTE } from './fake-github.js';
import type { FakeOwner, FakeRequest, FakeState } from './fake-github.js';

export interface CliRun {
  status: number;
  stdout: string;
  stderr: string;
  /** Requests this run sent, in order. */
  requests: FakeRequest[];
  /** The ones among them that would have changed something. */
  writes: FakeRequest[];
  /** What had been sent when the question of `answerWhenAsked` appeared. */
  sentBeforeAnswer?: FakeRequest[];
}

/** How the process a run happens in differs from the usual one. */
export interface Surroundings {
  /** Variables to set, or to remove when `undefined`. */
  env?: NodeJS.ProcessEnv;
  /** Close the reading end of stdout before anything is written to it. */
  closedStdout?: boolean;
  /** Keep stdin open, and write the reply only once the question is printed. */
  answerWhenAsked?: { question: string; reply: string };
}

export interface Fixture {
  dir: string;
  /** `input` is what stdin holds before it ends. */
  run(args: string[], input?: string, surroundings?: Surroundings): Promise<CliRun>;
  state(): FakeState;
  /** Change what GitHub holds between two runs. */
  edit(change: (state: FakeState) => void): void;
}

/** The GraphQL query for the account a token acts as, which changes nothing. */
function asksWhoActs(request: FakeRequest): boolean {
  const query = (request.body as { query?: unknown } | undefined)?.query;
  return typeof query === 'string' && query.startsWith('query { viewer ');
}

export function fixture(config: string, owners: Record<string, FakeOwner>): Fixture {
  const dir = mkdtempSync(join(tmpdir(), 'octoform-e2e-'));
  const statePath = join(dir, 'github.json');
  writeFileSync(join(dir, 'octoform.yml'), config, 'utf8');

  const state = (): FakeState => JSON.parse(readFileSync(statePath, 'utf8')) as FakeState;
  const save = (next: FakeState): void => writeFileSync(statePath, JSON.stringify(next), 'utf8');
  save({ actor: 'admin', owners, failures: {}, nextId: 100, requests: [] });

  const run = (
    args: string[],
    input?: string,
    surroundings: Surroundings = {},
  ): Promise<CliRun> => {
    const before = state().requests.length;
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      FAKE_GITHUB_STATE: statePath,
      GITHUB_TOKEN: 'fake-token',
      GH_TOKEN: undefined,
      ...surroundings.env,
    };
    const child = spawn(
      process.execPath,
      [
        '--import',
        new URL('./fake-github.js', import.meta.url).href,
        fileURLToPath(new URL('./run-cli.js', import.meta.url)),
        ...args,
      ],
      { cwd: dir, env },
    );
    let stdout = '';
    let stderr = '';
    let sentBeforeAnswer: FakeRequest[] | undefined;
    const asked = surroundings.answerWhenAsked;
    const answer = (): void => {
      if (!asked || sentBeforeAnswer || !(stdout + stderr).includes(asked.question)) return;
      sentBeforeAnswer = state().requests.slice(before);
      child.stdin.end(asked.reply);
    };
    if (surroundings.closedStdout) child.stdout.destroy();
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      answer();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
      answer();
    });
    if (!asked) child.stdin.end(input);

    return new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => {
        assert.notEqual(code, UNEXPECTED_ROUTE, stderr);
        const requests = state().requests.slice(before);
        resolve({
          status: code ?? -1,
          stdout,
          stderr,
          requests,
          writes: requests.filter((request) => request.method !== 'GET' && !asksWhoActs(request)),
          ...(sentBeforeAnswer === undefined ? {} : { sentBeforeAnswer }),
        });
      });
    });
  };

  return {
    dir,
    run,
    state,
    edit(change) {
      const next = state();
      change(next);
      save(next);
    },
  };
}
