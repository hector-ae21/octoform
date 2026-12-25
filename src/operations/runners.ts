/** Listing self-hosted runners, and removing one. */

import type { Octokit } from '@octokit/rest';
import { EXIT_SUCCESS } from '../cli-exit-codes.js';
import { printable } from '../report/format.js';
import { TEXT_IO } from '../report/io.js';
import { reportRunners } from '../report/operations.js';
import { paginateAll } from '../transports/rest.js';
import { archivedNote, confirmAndSend, ended, stopped } from './operation.js';
import { openCollection } from './repository.js';
import type {
  CollectionOptions,
  Io,
  OperationCollection,
  OwnerRun,
  OwnerScope,
  RunnerListOutput,
  RunnerRemovalOptions,
  RunnerRemovalOutput,
  RunnerSummary,
} from '../types/index.js';

export type { CollectionOptions, RunnerRemovalOptions } from '../types/index.js';

/** A runner as GitHub lists it. */
interface Runner {
  id: number;
  name: string;
  os: string;
  status: string;
  busy: boolean;
  labels: Array<{ name: string }>;
  runner_group_id?: number;
  version?: string | null;
}

async function readRunners(octokit: Octokit, at: OperationCollection): Promise<Runner[]> {
  return (await paginateAll(octokit, `GET ${at.path}/actions/runners`, at.params)) as Runner[];
}

function summarize(runner: Runner): RunnerSummary {
  const { name, os, status, busy, labels, runner_group_id: groupId, version } = runner;
  return {
    name,
    os,
    labels: labels.map((label) => label.name),
    status,
    busy,
    ...(groupId === undefined ? {} : { groupId }),
    ...(version ? { version } : {}),
  };
}

const held = (repository: string | undefined): { repository?: string } =>
  repository === undefined ? {} : { repository };

/** List the runners of the organization, or of one repository. */
export async function listRunners(
  octokit: Octokit,
  scope: OwnerScope,
  options: CollectionOptions = {},
): Promise<number> {
  return (await runRunnerList(octokit, scope, options, TEXT_IO)).status;
}

/** {@link listRunners}, returning what it read and printing where `io` says. */
export async function runRunnerList(
  octokit: Octokit,
  scope: OwnerScope,
  options: CollectionOptions,
  io: Io,
): Promise<OwnerRun<RunnerListOutput>> {
  const at = await openCollection(octokit, scope, options.repo);
  if ('error' in at) {
    const result: RunnerListOutput = {
      ...held(options.repo),
      action: 'list',
      outcome: at.outcome,
    };
    return ended(at.status, result, at.error);
  }
  const runners = (await readRunners(octokit, at)).map(summarize);
  reportRunners(at.place, runners, io.say);
  return ended<RunnerListOutput>(EXIT_SUCCESS, {
    ...held(at.repository),
    action: 'list',
    outcome: 'listed',
    runners,
  });
}

/**
 * Remove the one idle runner with exactly this name. It has to be registered
 * again to come back, so with `yes` it also needs `allowDestructive`.
 */
export async function removeRunner(
  octokit: Octokit,
  scope: OwnerScope,
  runner: string,
  options: RunnerRemovalOptions = {},
): Promise<number> {
  return (await runRunnerRemoval(octokit, scope, runner, options, TEXT_IO)).status;
}

/** {@link removeRunner}, returning what it did and printing and asking where `io` says. */
export async function runRunnerRemoval(
  octokit: Octokit,
  scope: OwnerScope,
  requested: string,
  options: RunnerRemovalOptions,
  io: Io,
): Promise<OwnerRun<RunnerRemovalOutput>> {
  const result = (
    outcome: RunnerRemovalOutput['outcome'],
    repository = options.repo,
  ): RunnerRemovalOutput => ({
    ...held(repository),
    runner: requested,
    action: 'remove',
    outcome,
  });
  const at = await openCollection(octokit, scope, options.repo);
  if ('error' in at) return ended(at.status, result(at.outcome), at.error);

  const [found, another] = (await readRunners(octokit, at)).filter(
    (runner) => runner.name === requested,
  );
  if (!found) {
    const missing = stopped(
      'failed',
      'github.not-found',
      (quote) => `${quote(at.place)} has no runner "${quote(requested)}".`,
    );
    return ended(missing.status, result(missing.outcome, at.repository), missing.error);
  }
  if (another || found.busy) {
    const refused = stopped('refused', 'run.state-conflict', (quote) =>
      another
        ? `${quote(at.place)} has several runners named "${quote(requested)}", so which one is meant cannot be told.`
        : `Runner "${quote(requested)}" of ${quote(at.place)} is running a job, so it is not removed.`,
    );
    return ended(refused.status, result(refused.outcome, at.repository), refused.error);
  }
  const authorized = options.allowDestructive === true;
  if (options.yes && !authorized) {
    const refused = stopped(
      'refused',
      'run.needs-permission',
      (quote) =>
        `Removing runner "${quote(requested)}" of ${quote(at.place)} is destructive, and --yes does not authorize it. Add --allow-destructive.`,
    );
    return ended(refused.status, result(refused.outcome, at.repository), refused.error);
  }

  const route: string = `DELETE ${at.path}/actions/runners/{runner_id}`;
  const sent = await confirmAndSend(
    `Remove runner "${printable(requested)}" (${printable(found.os)}, ${printable(found.status)}) of ${printable(at.place)}.${archivedNote(at.archived, at.place)}`,
    'list the runners before trying again',
    () =>
      octokit.request(route, {
        ...at.params,
        runner_id: found.id,
      }),
    options,
    io,
    {
      consequence: 'It has to be registered again to come back.',
      owner: scope.owner,
      authorized,
    },
  );
  if ('error' in sent) {
    return ended(sent.status, result(sent.outcome, at.repository), sent.error);
  }
  io.say('Removed.');
  return ended(EXIT_SUCCESS, result('removed', at.repository));
}
