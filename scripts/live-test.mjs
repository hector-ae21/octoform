import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createGitHub } from './live/github.mjs';
import { checkArguments } from './live/preflight.mjs';
import { renderReport } from './live/report.mjs';
import { runSuite } from './live/run.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (path) => JSON.parse(await readFile(resolve(root, path), 'utf8'));

/** Run the built CLI and parse the one document it writes. */
function cli(args) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [
      resolve(root, 'bin/octoform.js'),
      ...args,
      '--format',
      'json',
    ]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', fail);
    child.on('close', (status) => {
      try {
        done({ status, document: JSON.parse(stdout) });
      } catch {
        fail(new Error(`octoform ${args[0]} exited ${status}: ${stderr.trim()}`));
      }
    });
  });
}

async function main() {
  const { values } = parseArgs({
    options: {
      owner: { type: 'string' },
      repo: { type: 'string' },
      confirm: { type: 'string' },
      report: { type: 'string' },
      only: { type: 'string' },
    },
    strict: true,
  });
  checkArguments(values);
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is required');

  const directory = await mkdtemp(join(tmpdir(), 'octoform-live-'));
  let interrupted = false;
  const interrupt = () => {
    interrupted = true;
    console.error('Interrupted. Finishing the current request, then cleaning up.');
  };
  process.on('SIGINT', interrupt);

  try {
    const run = await runSuite({
      github: createGitHub(token),
      cli,
      owner: values.owner,
      repo: values.repo,
      only: values.only,
      directory,
      log: (line) => console.error(line),
      interrupted: () => interrupted,
    });
    const report = renderReport(run, {
      date: new Date().toISOString(),
      version: (await readJson('package.json')).version,
      token,
    });
    if (values.report) await writeFile(resolve(values.report), report);
    else console.log(report);
    process.exitCode = run.exitCode;
  } finally {
    process.off('SIGINT', interrupt);
    await rm(directory, { recursive: true, force: true });
  }
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
