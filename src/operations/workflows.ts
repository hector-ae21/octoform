/** Dispatching, enabling and disabling one workflow of one repository. */

import type { Octokit } from '@octokit/rest';
import { findCredentialShapedValue } from '../config/credential-scan.js';
import { EXIT_SUCCESS, EXIT_USAGE_ERROR } from '../cli-exit-codes.js';
import { printable } from '../report/format.js';
import { TEXT_IO, complain } from '../report/io.js';
import { archivedNote, confirmAndSend, ended, readTarget, stopped } from './operation.js';
import { openRepository } from './repository.js';
import type {
  DispatchOptions,
  Io,
  OperationOptions,
  OperationRepository,
  OwnerRun,
  OwnerScope,
  StoppedOperation,
  WorkflowOutput,
} from '../types/index.js';

export type { DispatchOptions, OperationOptions } from '../types/index.js';

/** A workflow as GitHub answers it. */
interface Workflow {
  id: number;
  name: string;
  path: string;
  state: string;
}

/** A workflow that was found, and how to name it in text. */
interface OpenWorkflow {
  repository: OperationRepository;
  workflow: Workflow;
  label: string;
}

async function openWorkflow(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  requested: string,
): Promise<OpenWorkflow | StoppedOperation> {
  const repository = await openRepository(octokit, scope, repo);
  if ('error' in repository) return repository;
  const { owner } = scope;
  const workflow = await readTarget<Workflow>(() =>
    octokit.request('GET /repos/{owner}/{repo}/actions/workflows/{workflow_id}', {
      owner,
      repo: repository.name,
      workflow_id: requested,
    }),
  );
  if (!workflow) {
    return stopped(
      'failed',
      'github.not-found',
      (quote) =>
        `${quote(owner)}/${quote(repository.name)} has no workflow "${quote(requested)}", or the token cannot see it.`,
    );
  }
  const label = `workflow "${printable(workflow.name)}" (${printable(workflow.path)}) of ${printable(owner)}/${printable(repository.name)}`;
  return { repository, workflow, label };
}

/** The workflow is in no state the action can start from. */
function conflict(
  found: OpenWorkflow,
  consequence: string,
): (quote: (value: string) => string) => string {
  return (quote) =>
    `Workflow "${quote(found.workflow.name)}" is ${quote(found.workflow.state)}, ${consequence}`;
}

/**
 * Run a workflow that declares `workflow_dispatch`, on a branch or tag.
 *
 * An input that looks like a credential is refused before anything is sent.
 */
export async function dispatchWorkflow(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  workflow: string,
  options: DispatchOptions = {},
): Promise<number> {
  return (await runDispatch(octokit, scope, repo, workflow, options, TEXT_IO)).status;
}

/** {@link dispatchWorkflow}, returning what it did and printing and asking where `io` says. */
export async function runDispatch(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  requested: string,
  options: DispatchOptions,
  io: Io,
): Promise<OwnerRun<WorkflowOutput>> {
  const result = (
    outcome: WorkflowOutput['outcome'],
    repository = repo,
    more: Pick<WorkflowOutput, 'ref' | 'run'> = {},
  ): WorkflowOutput => ({
    repository,
    workflow: requested,
    action: 'dispatch',
    outcome,
    ...more,
  });
  const inputs = options.inputs ?? {};
  if (findCredentialShapedValue(inputs) !== undefined) {
    const message =
      'An input holds what looks like a GitHub token, so nothing was sent. Keep it in a secret instead.';
    complain(message);
    return ended(EXIT_USAGE_ERROR, result('refused'), { code: 'usage.invalid-value', message });
  }

  const found = await openWorkflow(octokit, scope, repo, requested);
  if ('error' in found) return ended(found.status, result(found.outcome), found.error);
  const { name } = found.repository;
  const ref = options.ref ?? found.repository.defaultBranch;
  if (found.workflow.state !== 'active') {
    const refused = stopped(
      'refused',
      'run.state-conflict',
      conflict(found, 'so it cannot be dispatched.'),
    );
    return ended(refused.status, result(refused.outcome, name, { ref }), refused.error);
  }

  const listed = Object.entries(inputs)
    .map(([key, value]) => `${printable(key)}=${printable(value)}`)
    .join(', ');
  const sent = await confirmAndSend(
    `Dispatch ${found.label} on ${printable(ref)}.${listed ? `\nInputs: ${listed}` : ''}${archivedNote(found.repository.archived, `${scope.owner}/${name}`)}`,
    `check the runs of the workflow in the Actions tab of ${scope.owner}/${name} before dispatching it again`,
    () =>
      octokit.request('POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches', {
        owner: scope.owner,
        repo: name,
        workflow_id: found.workflow.id,
        ref,
        ...(options.inputs === undefined ? {} : { inputs }),
      }),
    options,
    io,
  );
  if ('error' in sent) return ended(sent.status, result(sent.outcome, name, { ref }), sent.error);

  const started = (sent.data || {}) as { workflow_run_id?: number; html_url?: string };
  const run = started.workflow_run_id;
  io.say(
    run === undefined
      ? 'Dispatched.'
      : `Dispatched as run ${run}: ${printable(started.html_url ?? '')}`,
  );
  return ended(
    EXIT_SUCCESS,
    result('dispatched', name, { ref, ...(run === undefined ? {} : { run }) }),
  );
}

/** Enable a workflow that is disabled. */
export async function enableWorkflow(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  workflow: string,
  options: OperationOptions = {},
): Promise<number> {
  return (await runEnable(octokit, scope, repo, workflow, options, TEXT_IO)).status;
}

/** {@link enableWorkflow}, returning what it did and printing and asking where `io` says. */
export async function runEnable(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  workflow: string,
  options: OperationOptions,
  io: Io,
): Promise<OwnerRun<WorkflowOutput>> {
  return await switchWorkflow('enable', octokit, scope, repo, workflow, options, io);
}

/** Disable a workflow, so that nothing starts it until it is enabled again. */
export async function disableWorkflow(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  workflow: string,
  options: OperationOptions = {},
): Promise<number> {
  return (await runDisable(octokit, scope, repo, workflow, options, TEXT_IO)).status;
}

/** {@link disableWorkflow}, returning what it did and printing and asking where `io` says. */
export async function runDisable(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  workflow: string,
  options: OperationOptions,
  io: Io,
): Promise<OwnerRun<WorkflowOutput>> {
  return await switchWorkflow('disable', octokit, scope, repo, workflow, options, io);
}

async function switchWorkflow(
  action: 'enable' | 'disable',
  octokit: Octokit,
  scope: OwnerScope,
  repo: string,
  requested: string,
  options: OperationOptions,
  io: Io,
): Promise<OwnerRun<WorkflowOutput>> {
  const result = (outcome: WorkflowOutput['outcome'], repository = repo): WorkflowOutput => ({
    repository,
    workflow: requested,
    action,
    outcome,
  });
  const found = await openWorkflow(octokit, scope, repo, requested);
  if ('error' in found) return ended(found.status, result(found.outcome), found.error);
  const { name } = found.repository;
  const { state } = found.workflow;

  if (state === 'deleted') {
    const refused = stopped(
      'refused',
      'run.state-conflict',
      conflict(found, `so there is nothing to ${action}.`),
    );
    return ended(refused.status, result(refused.outcome, name), refused.error);
  }
  if ((state === 'active') === (action === 'enable')) {
    io.say(`The ${found.label} is already ${action}d (${printable(state)}). Nothing was sent.`);
    return ended(EXIT_SUCCESS, result('unchanged', name));
  }

  const question =
    action === 'enable'
      ? `Enable ${found.label}, which is ${printable(state)}.`
      : `Disable ${found.label}. Nothing starts it until it is enabled again.`;
  const sent = await confirmAndSend(
    `${question}${archivedNote(found.repository.archived, `${scope.owner}/${name}`)}`,
    'run the command again, which reads the state first',
    () =>
      octokit.request(`PUT /repos/{owner}/{repo}/actions/workflows/{workflow_id}/${action}`, {
        owner: scope.owner,
        repo: name,
        workflow_id: found.workflow.id,
      }),
    options,
    io,
  );
  if ('error' in sent) return ended(sent.status, result(sent.outcome, name), sent.error);
  io.say(action === 'enable' ? 'Enabled.' : 'Disabled.');
  return ended(EXIT_SUCCESS, result(`${action}d`, name));
}
