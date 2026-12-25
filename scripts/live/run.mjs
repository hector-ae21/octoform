import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { cleanup } from './cleanup.mjs';
import { guard } from './guard.mjs';
import { createLedger } from './ledger.mjs';
import { PHASES } from './phases.mjs';
import { preflight } from './preflight.mjs';
import { describeChange } from './report.mjs';
import { compareSnapshots, stable, takeSnapshot } from './snapshot.mjs';

const ALLOW = ['--yes', '--allow-destructive'];
const SETTLE_DELAYS = [5_000, 10_000, 20_000];
const INTERRUPT_CHECK = 500;

/**
 * Run the suite: refuse an unfit repository, snapshot the organization, run the
 * phases, clean up whatever happened, and compare with a second snapshot.
 *
 * `cli` runs octoform and answers `{ status, document }`. `interrupted` says
 * whether the operator asked to stop. `wait` pauses for the given milliseconds
 * before changes still pending after an apply are planned again.
 *
 * @returns What the report is written from.
 */
export async function runSuite({
  github,
  cli,
  owner,
  repo,
  directory,
  only,
  log = () => undefined,
  interrupted = () => false,
  wait = (milliseconds) => pause(milliseconds, interrupted),
  phases = PHASES,
}) {
  if (only !== undefined && !phases.some((phase) => phase.id === only)) {
    throw new Error(`Unknown phase: ${only}. One of ${phases.map(({ id }) => id).join(', ')}.`);
  }
  const context = await preflight(github, { owner, repo });
  log('Reading the organization before the run.');
  const before = await takeSnapshot(github, owner);
  const ledger = createLedger();
  const appliedKeys = new Set();
  const run = { github, cli, context, ledger, appliedKeys, directory, interrupted, wait };
  const results = [];
  let failed = false;

  for (const phase of phases) {
    if (only !== undefined && phase.id !== only) continue;
    const result = { id: phase.id, steps: [], duration: 0 };
    results.push(result);
    if (failed) {
      result.skipped = 'not run after an earlier failure';
    } else {
      log(`Phase ${phase.id}.`);
      const started = Date.now();
      try {
        for (const step of phase.steps(context)) await runStep(run, step, result);
      } catch (error) {
        failed = true;
        result.error = error.message;
        log(`Phase ${phase.id} failed: ${error.message}`);
      }
      result.duration = Date.now() - started;
    }
  }
  log('Cleaning up.');
  const left = await cleanup(github, context, ledger);
  for (const line of left) log(`Left behind: ${line}`);

  let differences = [];
  let comparisonError;
  try {
    log('Reading the organization after the run.');
    differences = compareSnapshots(before, stable(await takeSnapshot(github, owner)));
  } catch (error) {
    comparisonError = error.message;
  }
  for (const path of differences) log(`Differs: ${path.join('/')}`);

  return {
    context,
    phases: results,
    left,
    differences,
    comparisonError,
    repositories: Object.keys(before.repositories),
    exitCode: failed || left.length > 0 || differences.length > 0 || comparisonError ? 1 : 0,
  };
}

async function runStep(run, step, result) {
  if (run.interrupted()) throw new Error('Interrupted');
  const record = { name: step.name, changes: [], blocked: [] };
  result.steps.push(record);
  const config = join(run.directory, 'octoform.yml');
  await writeFile(config, JSON.stringify(step.policy, null, 2));
  const saved = join(run.directory, 'plan.json');
  const out = step.kind === 'converge' ? [] : ['--out', saved];

  const planned = await run.cli(['plan', '--config', config, ...out]);
  const { changes, blocked } = resultOf(planned, 'plan', [0, 1, 4]);
  record.changes = changes;
  record.blocked = blocked;
  requireExpected(blocked, step);
  guard(changes, run.context, step.policy);
  if (run.interrupted()) throw new Error('Interrupted');

  if (step.kind === 'stale') return await refuseStale(run, step, saved, changes);

  const held = await readSurvivors(run.github, step.survivors ?? []);
  if (changes.length > 0) {
    for (const change of changes) run.ledger.record(change);
    const args = step.kind === 'saved' ? ['apply', '--plan', saved] : ['apply', '--config', config];
    const applied = resultOf(await run.cli([...args, ...ALLOW]), 'apply', [0, 4, 5]);
    const unapplied = applied.outcomes.filter((outcome) => outcome.outcome !== 'applied');
    const failures = unapplied.filter((outcome) => outcome.outcome === 'failed');
    if (failures.length > 0) {
      throw new Error(
        `apply failed: ${failures.map(({ key, error }) => `${key}: ${error}`).join('; ')}`,
      );
    }
    requireExpected(unapplied, step);
    for (const { key, outcome } of applied.outcomes) {
      if (outcome === 'applied') run.appliedKeys.add(key);
    }
  }

  const pending = await converged(run, config, record);
  requireBlockedAfter(run, step, pending.blocked);

  const now = await readSurvivors(run.github, step.survivors ?? []);
  record.uncompared = [...held].filter(([, value]) => value === undefined).map(([label]) => label);
  const lost = [...held].filter(
    ([label, value]) => value !== undefined && now.get(label) !== value,
  );
  if (lost.length > 0) {
    throw new Error(`did not survive: ${lost.map(([label]) => label).join(', ')}`);
  }
}

/**
 * The plan that shows nothing left to change. GitHub can answer a read that
 * follows a write with the old value, so pending changes are planned again
 * after each delay, and `record.settledLate` says when that was needed.
 */
async function converged(run, config, record) {
  const plan = async () => resultOf(await run.cli(['plan', '--config', config]), 'plan', [0, 1, 4]);
  let pending = await plan();
  const keys = pending.changes.map(({ key }) => key);
  let plans = 0;
  for (const delay of SETTLE_DELAYS) {
    if (pending.changes.length === 0 || run.interrupted()) break;
    await run.wait(delay);
    if (run.interrupted()) break;
    pending = await plan();
    plans += 1;
  }
  if (pending.changes.length > 0) {
    throw new Error(`still pending: ${pending.changes.map(describeChange).join('; ')}`);
  }
  if (plans > 0) record.settledLate = { keys, plans };
  return pending;
}

/** Sleep for the time given, or less once the operator asks to stop. */
async function pause(milliseconds, interrupted) {
  for (let left = milliseconds; left > 0 && !interrupted(); left -= INTERRUPT_CHECK) {
    await sleep(Math.min(left, INTERRUPT_CHECK));
  }
}

async function refuseStale(run, step, saved, changes) {
  if (changes.length === 0) throw new Error('the plan to make stale has no change');
  const { change, method, path, body } = step.disturb;
  guard([change], run.context);
  run.ledger.record(change);
  await run.github.write(method, path, body);
  const { status, document } = await run.cli(['apply', '--plan', saved, ...ALLOW]);
  if (document.error?.code !== 'plan.stale') {
    throw new Error(`a stale plan was not refused: exit ${status}`);
  }
}

/** The single owner's result of a document, or why there is none. */
function resultOf({ status, document }, command, accepted) {
  const entry = document.owners?.[0];
  const result = entry?.result;
  const problem = document.error ?? entry?.error;
  if (!result || !accepted.includes(status)) {
    const reason = result ? ' with a result that was not expected' : ': no result';
    throw new Error(`${command} exited ${status}${problem ? `: ${problem.message}` : reason}`);
  }
  if (result.errors?.length) {
    throw new Error(
      `${command} could not read: ${result.errors
        .map(({ repo, message }) => `${repo}: ${message}`)
        .join('; ')}`,
    );
  }
  return result;
}

/** Accept a blocked change only when the step lists it for this account. */
function requireExpected(blocked, step) {
  const unexpected = blocked.filter(
    (change) =>
      change.key !== undefined &&
      !step.expectBlocked.some((prefix) => change.key.startsWith(prefix)),
  );
  if (unexpected.length > 0) {
    throw new Error(
      `blocked: ${unexpected
        .map((change) => `${change.key}: ${change.blocked ?? change.error}`)
        .join('; ')}`,
    );
  }
}

/**
 * Check the plan that follows an apply: every entry of
 * `step.expectBlockedAfter` that applies to this run has to be blocked with its
 * code, and nothing else may be blocked beyond what the step accepts.
 */
function requireBlockedAfter(run, step, blocked) {
  const expected = (step.expectBlockedAfter ?? []).filter(({ onceApplied }) =>
    run.appliedKeys.has(onceApplied),
  );
  const matches = (entry, change) => change.key === entry.key && change.blockedCode === entry.code;
  requireExpected(
    blocked.filter((change) => !expected.some((entry) => matches(entry, change))),
    step,
  );
  const missing = expected.filter((entry) => !blocked.some((change) => matches(entry, change)));
  if (missing.length > 0) {
    throw new Error(`not blocked as expected: ${missing.map(({ key }) => key).join(', ')}`);
  }
}

async function readSurvivors(github, survivors) {
  const held = new Map();
  for (const { label, path, find, follow, pick } of survivors) {
    let { status, body } = await github.read(path);
    if (status === 200 && find) body = find(body);
    if (status === 200 && body && follow) ({ status, body } = await github.read(follow(body)));
    held.set(label, status === 200 && body ? JSON.stringify(stable(pick(body))) : undefined);
  }
  return held;
}
