/** The temporary limit on who can interact with repositories. */

import type { Octokit } from '@octokit/rest';
import { EXIT_SUCCESS } from '../cli-exit-codes.js';
import { printable } from '../report/format.js';
import { TEXT_IO } from '../report/io.js';
import { archivedNote, confirmAndSend, ended, stopped } from './operation.js';
import { openCollection, replacedRepository } from './repository.js';
import type {
  CollectionOptions,
  InteractionLimit,
  InteractionOptions,
  InteractionRequest,
  InteractionsOutput,
  Io,
  OperationCollection,
  OwnerRun,
  OwnerScope,
  StoppedOperation,
} from '../types/index.js';

export type { CollectionOptions, InteractionOptions, InteractionRequest } from '../types/index.js';

/** A collection that was opened, and the limit in force on it. */
interface OpenLimit {
  at: OperationCollection;
  inForce: InteractionLimit | null;
}

/**
 * The limit in force, or `null` when GitHub answers with none.
 *
 * @throws When an answer that should hold the limit arrives empty.
 */
async function readLimit(
  octokit: Octokit,
  at: OperationCollection,
): Promise<InteractionLimit | null> {
  const route: string = `GET ${at.path}/interaction-limits`;
  const { data, status } = (await octokit.request(route, at.params)) as {
    data: unknown;
    status: number;
  };
  const answered = typeof data === 'object' && data !== null && !(data instanceof ArrayBuffer);
  if (status !== 204 && !answered) throw new Error(`${route} answered without its content`);
  const { limit, origin, expires_at } = (answered ? data : {}) as {
    limit?: string;
    origin?: string;
    expires_at?: string;
  };
  if (limit === undefined) return null;
  return {
    limit,
    origin: origin ?? 'unknown',
    ...(expires_at === undefined ? {} : { expiresAt: expires_at }),
  };
}

const until = ({ expiresAt }: InteractionLimit): string =>
  expiresAt === undefined ? '' : ` until ${printable(expiresAt)}`;

const described = (inForce: InteractionLimit): string =>
  `${printable(inForce.limit)}${until(inForce)}, set on the ${printable(inForce.origin)}`;

/**
 * The limit of a repository that is set above it, which cannot be changed from
 * the repository.
 */
function setElsewhere(open: OpenLimit, owner: string): StoppedOperation | undefined {
  const { at, inForce } = open;
  if (at.repository === undefined || inForce === null) return undefined;
  if (inForce.origin !== 'organization' && inForce.origin !== 'user') return undefined;
  const holder = inForce.origin === 'organization' ? 'organization' : 'account';
  return stopped(
    'refused',
    'run.state-conflict',
    (quote) =>
      `The limit of ${quote(at.place)} is set on the ${holder} ${quote(owner)}, so it is changed there.`,
  );
}

function resultOf(
  action: InteractionsOutput['action'],
  repository: string | undefined,
): (
  outcome: InteractionsOutput['outcome'],
  more?: Pick<InteractionsOutput, 'repository' | 'inForce' | 'requested'>,
) => InteractionsOutput {
  return (outcome, more = {}) => ({
    ...(repository === undefined ? {} : { repository }),
    ...more,
    action,
    outcome,
  });
}

const found = ({ at, inForce }: OpenLimit): Pick<InteractionsOutput, 'repository' | 'inForce'> => ({
  ...(at.repository === undefined ? {} : { repository: at.repository }),
  inForce,
});

/** Print the limit on interactions in force. */
export async function showInteractionLimit(
  octokit: Octokit,
  scope: OwnerScope,
  options: CollectionOptions = {},
): Promise<number> {
  return (await runInteractionShow(octokit, scope, options, TEXT_IO)).status;
}

/** {@link showInteractionLimit}, returning what it read and printing where `io` says. */
export async function runInteractionShow(
  octokit: Octokit,
  scope: OwnerScope,
  options: CollectionOptions,
  io: Io,
): Promise<OwnerRun<InteractionsOutput>> {
  const result = resultOf('show', options.repo);
  const at = await openCollection(octokit, scope, options.repo);
  if ('error' in at) return ended(at.status, result(at.outcome), at.error);
  const inForce = await readLimit(octokit, at);
  io.say(
    inForce === null
      ? `${printable(at.place)} has no limit on interactions.`
      : `Interactions on ${printable(at.place)} are limited to ${described(inForce)}.`,
  );
  return ended(EXIT_SUCCESS, result('shown', found({ at, inForce })));
}

/**
 * Limit who can interact, for the time given. A limit identical to the one in
 * force is sent too, since that starts its time again.
 */
export async function limitInteractions(
  octokit: Octokit,
  scope: OwnerScope,
  requested: InteractionRequest,
  options: InteractionOptions = {},
): Promise<number> {
  return (await runInteractionLimit(octokit, scope, requested, options, TEXT_IO)).status;
}

/** {@link limitInteractions}, returning what it did and printing and asking where `io` says. */
export async function runInteractionLimit(
  octokit: Octokit,
  scope: OwnerScope,
  requested: InteractionRequest,
  options: InteractionOptions,
  io: Io,
): Promise<OwnerRun<InteractionsOutput>> {
  const result = resultOf('limit', options.repo);
  const { limit, duration } = requested;
  const asked = { requested: { limit, duration } };
  const at = await openCollection(octokit, scope, options.repo);
  if ('error' in at) return ended(at.status, result(at.outcome, asked), at.error);
  if (at.repository !== undefined && at.visibility !== 'public') {
    const refused = stopped(
      'refused',
      'run.state-conflict',
      (quote) =>
        `${quote(at.place)} is not public, and interaction limits apply to public repositories only.`,
    );
    return ended(
      refused.status,
      result(refused.outcome, { ...asked, repository: at.repository }),
      refused.error,
    );
  }

  const open = { at, inForce: await readLimit(octokit, at) };
  const seen = { ...asked, ...found(open) };
  const above = setElsewhere(open, scope.owner);
  if (above) return ended(above.status, result(above.outcome, seen), above.error);

  const { inForce } = open;
  const lines = [
    `Limit interactions on ${printable(at.place)} to ${limit} for ${duration}.`,
    inForce === null ? 'No limit is in force now.' : `In force now: ${described(inForce)}.`,
    ...(inForce?.limit === limit
      ? ['The limit is the same, and sending it starts its time again.']
      : []),
    ...(at.repository === undefined
      ? [
          'It replaces the limits of its repositories.',
          'It reaches every public repository of the organization, those the configuration excludes included.',
        ]
      : []),
  ];
  const route: string = `PUT ${at.path}/interaction-limits`;
  const sent = await confirmAndSend(
    `${lines.join('\n')}${archivedNote(at.archived, at.place)}`,
    'look at the limit with ops interactions show before sending it again',
    () => octokit.request(route, { ...at.params, limit, expiry: duration }),
    options,
    io,
    undefined,
    () => replacedRepository(octokit, at),
  );
  if ('error' in sent) return ended(sent.status, result(sent.outcome, seen), sent.error);
  const expires = (sent.data as { expires_at?: string } | undefined)?.expires_at;
  io.say(expires === undefined ? 'Limited.' : `Limited until ${printable(expires)}.`);
  return ended(EXIT_SUCCESS, result('limited', seen));
}

/** Remove the limit on interactions, when there is one. */
export async function clearInteractionLimit(
  octokit: Octokit,
  scope: OwnerScope,
  options: InteractionOptions = {},
): Promise<number> {
  return (await runInteractionClear(octokit, scope, options, TEXT_IO)).status;
}

/** {@link clearInteractionLimit}, returning what it did and printing and asking where `io` says. */
export async function runInteractionClear(
  octokit: Octokit,
  scope: OwnerScope,
  options: InteractionOptions,
  io: Io,
): Promise<OwnerRun<InteractionsOutput>> {
  const result = resultOf('clear', options.repo);
  const at = await openCollection(octokit, scope, options.repo);
  if ('error' in at) return ended(at.status, result(at.outcome), at.error);
  const open = { at, inForce: await readLimit(octokit, at) };
  const seen = found(open);
  const { inForce } = open;
  if (inForce === null) {
    io.say('Nothing to clear.');
    return ended(EXIT_SUCCESS, result('unchanged', seen));
  }
  const above = setElsewhere(open, scope.owner);
  if (above) return ended(above.status, result(above.outcome, seen), above.error);

  const route: string = `DELETE ${at.path}/interaction-limits`;
  const sent = await confirmAndSend(
    `Remove the limit on interactions on ${printable(at.place)}. In force now: ${described(inForce)}.${archivedNote(at.archived, at.place)}`,
    'run the command again, which reads the limit first',
    () => octokit.request(route, at.params),
    options,
    io,
    undefined,
    () => replacedRepository(octokit, at),
  );
  if ('error' in sent) return ended(sent.status, result(sent.outcome, seen), sent.error);
  io.say('Cleared.');
  return ended(EXIT_SUCCESS, result('cleared', seen));
}
