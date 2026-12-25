/**
 * Measures `plan` over the fake GitHub of the tests, on simulated estates of
 * several sizes, and prints the requests, time and peak memory of each.
 *
 * Every size runs in a process of its own, so that its peak memory is its own.
 * The figures include the fake and the estate it holds.
 */

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ACCOUNTS = [1, 5, 20];
const REPOSITORIES = [10, 100, 1000];

const built = (path) => new URL(`../.test-build/${path}`, import.meta.url).href;

/** Plan one estate in this process and send its figures to the parent. */
async function measure(scale) {
  const { scaledConfig, scaledOwners } = await import(built('test/support/scale.js'));
  const { serve } = await import(built('test/support/fake-github.js'));
  const { main } = await import(built('src/cli.js'));

  const state = {
    actor: 'admin',
    owners: scaledOwners(scale),
    failures: {},
    nextId: 100,
    requests: [],
  };
  globalThis.fetch = serve(state);
  process.env.GITHUB_TOKEN = 'fake-token';
  const directory = mkdtempSync(join(tmpdir(), 'octoform-benchmark-'));
  const config = join(directory, 'octoform.yml');
  writeFileSync(config, scaledConfig(scale), 'utf8');

  const started = performance.now();
  const status = await main(['plan', '--config', config, '--format', 'json']);
  const seconds = (performance.now() - started) / 1000;
  const megabytes = process.resourceUsage().maxRSS / 1024;
  rmSync(directory, { recursive: true, force: true });
  process.send({ status, requests: state.requests.length, seconds, megabytes });
}

/** The figures of one size, measured in a child process. */
function measured({ accounts, repositories }) {
  const child = spawn(process.execPath, [process.argv[1], String(accounts), String(repositories)], {
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let figures;
  let errors = '';
  child.stderr.on('data', (chunk) => (errors += chunk));
  child.on('message', (message) => (figures = message));
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', () => {
      if (figures?.status === 1) resolve(figures);
      else reject(new Error(`plan did not report pending changes: ${errors}`));
    });
  });
}

const [accounts, repositories] = process.argv.slice(2).map(Number);
if (accounts === undefined) {
  console.log('| Accounts | Repositories | Requests | Seconds | Peak memory (MB) |');
  console.log('| -------: | -----------: | -------: | ------: | ---------------: |');
  for (const count of ACCOUNTS) {
    for (const total of REPOSITORIES) {
      const figures = await measured({ accounts: count, repositories: total });
      console.log(
        `| ${count} | ${total} | ${figures.requests} | ${figures.seconds.toFixed(2)} | ` +
          `${Math.round(figures.megabytes)} |`,
      );
    }
  }
} else {
  await measure({ accounts, repositories });
}
