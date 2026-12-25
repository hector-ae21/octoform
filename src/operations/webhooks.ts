/** Reading the deliveries of one webhook, and sending one again. */

import type { Octokit } from '@octokit/rest';
import { EXIT_SUCCESS, EXIT_USAGE_ERROR } from '../cli-exit-codes.js';
import { urlProblem } from '../config/shape.js';
import { printable } from '../report/format.js';
import { TEXT_IO, complain } from '../report/io.js';
import { reportDeliveries } from '../report/operations.js';
import { hookAddress } from '../resources/webhooks/model.js';
import type { RawHook } from '../resources/webhooks/model.js';
import { paginateAll } from '../transports/rest.js';
import { archivedNote, confirmAndSend, ended, readTarget, stopped } from './operation.js';
import { openCollection } from './repository.js';
import type {
  CollectionOptions,
  DeliveryListOutput,
  DeliverySummary,
  Io,
  OperationCollection,
  OwnerRun,
  OwnerScope,
  RedeliveryOptions,
  RedeliveryOutput,
  StoppedOperation,
} from '../types/index.js';

export type { CollectionOptions, RedeliveryOptions } from '../types/index.js';

/** A delivery as GitHub lists it, with its id as text. */
interface Delivery {
  id: string;
  event: string;
  action?: string | null;
  status: string;
  status_code: number;
  delivered_at: string;
  redelivery: boolean;
}

/** A webhook that was found. */
interface OpenHook {
  at: OperationCollection;
  id: number;
}

/** An address as it may be printed: without credentials, query or fragment. */
function shownAddress(url: string): string {
  try {
    const { origin, pathname } = new URL(url);
    return `${origin}${pathname}`;
  } catch {
    return url.replace(/[?#].*$/su, '');
  }
}

/** The refusal of an address no webhook can have. It is never repeated. */
function refusedAddress(url: string): OwnerRun<never>['error'] {
  const problem = urlProblem(url);
  if (problem === undefined) return undefined;
  const message = `--url must be ${problem}.`;
  complain(message);
  return { code: 'usage.invalid-value', message };
}

async function openHook(
  octokit: Octokit,
  scope: OwnerScope,
  url: string,
  repo: string | undefined,
): Promise<OpenHook | StoppedOperation> {
  const at = await openCollection(octokit, scope, repo);
  if ('error' in at) return at;
  const hooks = (await paginateAll(octokit, `GET ${at.path}/hooks`, at.params)) as RawHook[];
  const address = hookAddress(url);
  const [found, another] = hooks.filter((hook) => hookAddress(hook.config?.url ?? '') === address);
  if (!found) {
    return stopped(
      'failed',
      'github.not-found',
      (quote) => `${quote(at.place)} has no webhook for "${quote(shownAddress(url))}".`,
    );
  }
  if (another) {
    return stopped(
      'refused',
      'run.state-conflict',
      (quote) =>
        `${quote(at.place)} has several webhooks for "${quote(shownAddress(url))}", so which one is meant cannot be told.`,
    );
  }
  return { at, id: found.id };
}

/** Put quotes around the integers a number cannot hold exactly. */
function quoteLargeIntegers(json: string): string {
  return json.replace(
    /("(?:[^"\\]|\\.)*")|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/gu,
    (token, text: string | undefined) =>
      text !== undefined || !/^-?\d+$/u.test(token) || Number.isSafeInteger(Number(token))
        ? token
        : `"${token}"`,
  );
}

/**
 * One page of the deliveries, newest first. The answer is read as text, since
 * parsing it as it comes would round the ids.
 */
async function readDeliveries(octokit: Octokit, hook: OpenHook): Promise<Delivery[]> {
  const route: string = `GET ${hook.at.path}/hooks/{hook_id}/deliveries`;
  const { data } = await octokit.request(route, {
    ...hook.at.params,
    hook_id: hook.id,
    per_page: 30,
    request: { parseSuccessResponseBody: false },
  });
  const text = await new Response(data as ReadableStream).text();
  let listed: unknown;
  try {
    listed = JSON.parse(quoteLargeIntegers(text));
  } catch {
    /** The parser's message quotes the answer, so it is not passed on. */
    listed = undefined;
  }
  if (!Array.isArray(listed)) throw new Error(`${route} answered without its list`);
  return (listed as Delivery[])
    .map((delivery) => ({ ...delivery, id: String(delivery.id) }))
    .sort((one, other) => other.delivered_at.localeCompare(one.delivered_at));
}

/** What is kept of a delivery: nothing that was sent or answered. */
function summarize(delivery: Delivery): DeliverySummary {
  const { id, event, action, status, status_code, delivered_at, redelivery } = delivery;
  return {
    id,
    event,
    ...(action ? { action } : {}),
    status,
    code: status_code,
    deliveredAt: delivered_at,
    redelivery,
  };
}

/**
 * The delivery with this id, from the listing when it holds it. An older one is
 * read on its own, and only its summary is kept.
 */
async function findDelivery(
  octokit: Octokit,
  hook: OpenHook,
  id: string,
): Promise<DeliverySummary | undefined> {
  const listed = (await readDeliveries(octokit, hook)).find((delivery) => delivery.id === id);
  if (listed) return summarize(listed);
  const route: string = `GET ${hook.at.path}/hooks/{hook_id}/deliveries/{delivery_id}`;
  const older = await readTarget<Delivery>(() =>
    octokit.request(route, {
      ...hook.at.params,
      hook_id: hook.id,
      delivery_id: id,
    }),
  );
  return older && summarize({ ...older, id });
}

const held = (repository: string | undefined): { repository?: string } =>
  repository === undefined ? {} : { repository };

/** List the last deliveries of the webhook with this address. */
export async function listDeliveries(
  octokit: Octokit,
  scope: OwnerScope,
  url: string,
  options: CollectionOptions = {},
): Promise<number> {
  return (await runDeliveries(octokit, scope, url, options, TEXT_IO)).status;
}

/** {@link listDeliveries}, returning what it read and printing where `io` says. */
export async function runDeliveries(
  octokit: Octokit,
  scope: OwnerScope,
  url: string,
  options: CollectionOptions,
  io: Io,
): Promise<OwnerRun<DeliveryListOutput>> {
  const result = (
    outcome: DeliveryListOutput['outcome'],
    repository = options.repo,
    deliveries?: DeliverySummary[],
  ): DeliveryListOutput => ({
    ...held(repository),
    url: shownAddress(url),
    action: 'deliveries',
    outcome,
    ...(deliveries === undefined ? {} : { deliveries }),
  });
  const refused = refusedAddress(url);
  if (refused) {
    return ended(EXIT_USAGE_ERROR, { ...result('refused'), url: '' }, refused);
  }
  const hook = await openHook(octokit, scope, url, options.repo);
  if ('error' in hook) return ended(hook.status, result(hook.outcome), hook.error);
  const deliveries = (await readDeliveries(octokit, hook)).map(summarize);
  reportDeliveries(`${shownAddress(url)} of ${hook.at.place}`, deliveries, io.say);
  return ended(EXIT_SUCCESS, result('listed', hook.at.repository, deliveries));
}

/** Send one delivery of the webhook with this address again. */
export async function redeliverWebhook(
  octokit: Octokit,
  scope: OwnerScope,
  url: string,
  delivery: string,
  options: RedeliveryOptions = {},
): Promise<number> {
  return (await runRedeliver(octokit, scope, url, delivery, options, TEXT_IO)).status;
}

/** {@link redeliverWebhook}, returning what it did and printing and asking where `io` says. */
export async function runRedeliver(
  octokit: Octokit,
  scope: OwnerScope,
  url: string,
  id: string,
  options: RedeliveryOptions,
  io: Io,
): Promise<OwnerRun<RedeliveryOutput>> {
  const result = (
    outcome: RedeliveryOutput['outcome'],
    repository = options.repo,
  ): RedeliveryOutput => ({
    ...held(repository),
    url: shownAddress(url),
    delivery: id,
    action: 'redeliver',
    outcome,
  });
  const refused = refusedAddress(url);
  if (refused) {
    return ended(EXIT_USAGE_ERROR, { ...result('refused'), url: '' }, refused);
  }
  const hook = await openHook(octokit, scope, url, options.repo);
  if ('error' in hook) return ended(hook.status, result(hook.outcome), hook.error);
  const { at } = hook;

  const found = await findDelivery(octokit, hook, id);
  if (!found) {
    const missing = stopped(
      'failed',
      'github.not-found',
      (quote) =>
        `The webhook for "${quote(shownAddress(url))}" of ${quote(at.place)} has no delivery ${quote(id)}.`,
    );
    return ended(missing.status, result(missing.outcome, at.repository), missing.error);
  }

  const event = found.action ? `${found.event}.${found.action}` : found.event;
  const route: string = `POST ${at.path}/hooks/{hook_id}/deliveries/{delivery_id}/attempts`;
  const sent = await confirmAndSend(
    `Redeliver ${printable(id)} to ${printable(shownAddress(url))} of ${printable(at.place)}: ${printable(event)}, delivered ${printable(found.deliveredAt)}, which ended as ${printable(found.status)} (${found.code}).${archivedNote(at.archived, at.place)}`,
    'list the deliveries of the webhook before sending it again',
    () =>
      octokit.request(route, {
        ...at.params,
        hook_id: hook.id,
        delivery_id: id,
      }),
    options,
    io,
  );
  if ('error' in sent) {
    return ended(sent.status, result(sent.outcome, at.repository), sent.error);
  }
  io.say('Redelivery requested.');
  return ended(EXIT_SUCCESS, result('redelivered', at.repository));
}
