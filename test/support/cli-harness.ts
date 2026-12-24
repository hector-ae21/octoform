/** A configuration and a fake GitHub on disk, and the CLI spawned against them. */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UNEXPECTED_ROUTE } from './fake-github.js';
import type { FakeOwner, FakeRequest, FakeState } from './fake-github.js';

/**
 * The CLI reads its version from the `package.json` one directory above its
 * compiled sources, which for the test build is the build directory itself.
 * Test files run in parallel, so another one may be putting the same manifest
 * in place, which Windows reports as a refused rename.
 */
const buildManifest = new URL('../../package.json', import.meta.url);
const staged = new URL(`../../package.${process.pid}.tmp`, import.meta.url);
copyFileSync('package.json', staged);
try {
  renameSync(staged, buildManifest);
} catch (error) {
  if (!existsSync(buildManifest)) throw error;
  rmSync(staged);
}

export interface CliRun {
  status: number;
  stdout: string;
  stderr: string;
  /** Requests this run sent, in order. */
  requests: FakeRequest[];
  /** The ones among them that would have changed something. */
  writes: FakeRequest[];
}

export interface Fixture {
  dir: string;
  /** `input` is what stdin holds before it ends. */
  run(args: string[], input?: string): Promise<CliRun>;
  state(): FakeState;
  /** Change what GitHub holds between two runs. */
  edit(change: (state: FakeState) => void): void;
}

export function fixture(config: string, owners: Record<string, FakeOwner>): Fixture {
  const dir = mkdtempSync(join(tmpdir(), 'octoform-e2e-'));
  const statePath = join(dir, 'github.json');
  writeFileSync(join(dir, 'octoform.yml'), config, 'utf8');

  const state = (): FakeState => JSON.parse(readFileSync(statePath, 'utf8')) as FakeState;
  const save = (next: FakeState): void => writeFileSync(statePath, JSON.stringify(next), 'utf8');
  save({ actor: 'admin', owners, failures: {}, nextId: 100, requests: [] });

  const run = (args: string[], input?: string): Promise<CliRun> => {
    const before = state().requests.length;
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      FAKE_GITHUB_STATE: statePath,
      GITHUB_TOKEN: 'fake-token',
    };
    delete env.GH_TOKEN;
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
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdin.end(input);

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
          writes: requests.filter((request) => request.method !== 'GET'),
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
