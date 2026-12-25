/** Canceling one workflow run, or running it again. */

import type { Octokit } from '@octokit/rest';
import { EXIT_SUCCESS } from '../cli-exit-codes.js';
import { sameName } from '../core/names.js';
import { printable } from '../report/format.js';
import { TEXT_IO } from '../report/io.js';
import { archivedNote, confirmAndSend, ended, readTarget, stopped } from './operation.js';
import { openRepository } from './repository.js';
import type {
  Io,
  OperationOptions,
  OperationRepository,
  OwnerRun,
  OwnerScope,
  RerunOptions,
  RunOutput,
  StoppedOperation,
} from '../types/index.js';

export type { RerunOptions } from '../types/index.js';

/** A workflow run as GitHub answers it. */
interface WorkflowRun {
  name?: string | null;
  run_number: number;
  head_branch: string | null;
  status: string | null;
  conclusion: string | null;
  event?: string;
  /** `null` when the repository the run came from was deleted. */
  head_repository?: { full_name?: string } | null;
}

/** A run that was found, and how to name it in text. */
interface OpenRun {
  repository: OperationRepository;
  run: WorkflowRun;
  label: string;
}

/** The conclusions that leave no job to run again as a failed one. */
const NOTHING_FAILED: ReadonlySet<string> = new Set(['success', 'skipped', 'neutral']);

/** Where the code of a run comes from, when that is not the repository itself. */
function originOf({ head_repository: head }: WorkflowRun, repository: string): string {
  if (head === null) return ', from a repository that was deleted';
  const name = head?.full_name;
  return name === undefined || sameName(name, repository) ? '' : `, from "${printable(name)}"`;
}

async function openRun(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  id: number,
): Promise<OpenRun | StoppedOperation> {
  const repository = await openRepository(octokit, scope, repo);
  if ('error' in repository) return repository;
  const { owner } = scope;
  const run = await readTarget<WorkflowRun>(() =>
    octokit.request('GET /repos/{owner}/{repo}/actions/runs/{run_id}', {
      owner,
      repo: repository.name,
      run_id: id,
    }),
  );
  if (!run) {
    return stopped(
      'failed',
      'github.not-found',
      (quote) =>
        `${quote(owner)}/${quote(repository.name)} has no workflow run ${id}, or the token cannot see it.`,
    );
  }
  const branch = run.head_branch ? ` on "${printable(run.head_branch)}"` : '';
  const event = run.event ? `, event "${printable(run.event)}"` : '';
  const origin = originOf(run, `${owner}/${repository.name}`);
  const label = `run ${id} ("${printable(run.name ?? 'workflow')}" #${run.run_number}${branch}${event}${origin}) of ${printable(owner)}/${printable(repository.name)}`;
  return { repository, run, label };
}

function lookAt(owner: string, repo: string): string {
  return `look at the run in the Actions tab of ${owner}/${repo} before trying again`;
}

/** Cancel a workflow run that has not finished. */
export async function cancelRun(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  run: number,
  options: OperationOptions = {},
): Promise<number> {
  return (await runCancel(octokit, scope, repo, run, options, TEXT_IO)).status;
}

/** {@link cancelRun}, returning what it did and printing and asking where `io` says. */
export async function runCancel(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  id: number,
  options: OperationOptions,
  io: Io,
): Promise<OwnerRun<RunOutput>> {
  const result = (outcome: RunOutput['outcome'], repository = repo): RunOutput => ({
    repository,
    run: id,
    action: 'cancel',
    outcome,
  });
  const found = await openRun(octokit, scope, repo, id);
  if ('error' in found) return ended(found.status, result(found.outcome), found.error);
  const { name } = found.repository;
  const { status, conclusion } = found.run;

  if (status === 'completed') {
    io.say(
      `The ${found.label} has already finished (${printable(conclusion ?? 'completed')}). Nothing was sent.`,
    );
    return ended(EXIT_SUCCESS, result('unchanged', name));
  }

  const sent = await confirmAndSend(
    `Cancel ${found.label}, which is ${printable(status ?? 'not finished')}.${archivedNote(found.repository.archived, `${scope.owner}/${name}`)}`,
    lookAt(scope.owner, name),
    () =>
      octokit.request('POST /repos/{owner}/{repo}/actions/runs/{run_id}/cancel', {
        owner: scope.owner,
        repo: name,
        run_id: id,
      }),
    options,
    io,
  );
  if ('error' in sent) return ended(sent.status, result(sent.outcome, name), sent.error);
  io.say('Cancellation requested.');
  return ended(EXIT_SUCCESS, result('canceled', name));
}

/** Run a finished workflow run again, whole or only its failed jobs. */
export async function rerunRun(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  run: number,
  options: RerunOptions = {},
): Promise<number> {
  return (await runRerun(octokit, scope, repo, run, options, TEXT_IO)).status;
}

/** {@link rerunRun}, returning what it did and printing and asking where `io` says. */
export async function runRerun(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  id: number,
  options: RerunOptions,
  io: Io,
): Promise<OwnerRun<RunOutput>> {
  const result = (outcome: RunOutput['outcome'], repository = repo): RunOutput => ({
    repository,
    run: id,
    action: 'rerun',
    outcome,
  });
  const found = await openRun(octokit, scope, repo, id);
  if ('error' in found) return ended(found.status, result(found.outcome), found.error);
  const { name } = found.repository;
  const { status, conclusion } = found.run;

  if (status !== 'completed') {
    const refused = stopped(
      'refused',
      'run.state-conflict',
      (quote) =>
        `Run ${id} has not finished (${quote(status ?? 'unknown')}), so it cannot be run again.`,
    );
    return ended(refused.status, result(refused.outcome, name), refused.error);
  }
  if (options.failed && NOTHING_FAILED.has(conclusion ?? '')) {
    io.say(
      `The ${found.label} has no failed job (${printable(conclusion ?? '')}). Nothing was sent.`,
    );
    return ended(EXIT_SUCCESS, result('unchanged', name));
  }

  const what = options.failed ? 'the failed jobs of ' : '';
  const sent = await confirmAndSend(
    `Run ${what}${found.label} again. It ended as ${printable(conclusion ?? 'completed')}.${archivedNote(found.repository.archived, `${scope.owner}/${name}`)}`,
    lookAt(scope.owner, name),
    () =>
      octokit.request(
        `POST /repos/{owner}/{repo}/actions/runs/{run_id}/${options.failed ? 'rerun-failed-jobs' : 'rerun'}`,
        { owner: scope.owner, repo: name, run_id: id },
      ),
    options,
    io,
  );
  if ('error' in sent) return ended(sent.status, result(sent.outcome, name), sent.error);
  io.say('Started again.');
  return ended(EXIT_SUCCESS, result('restarted', name));
}
