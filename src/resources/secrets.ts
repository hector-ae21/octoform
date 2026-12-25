/** Reading, planning and sending secrets. */

import type { Octokit } from '@octokit/rest';
import { instantOf } from '../config/shape.js';
import { UNREADABLE } from '../config/sentinels.js';
import { sameName } from '../core/names.js';
import { readSecret } from '../secrets/environment.js';
import { seal } from '../secrets/seal.js';
import { paginateAll } from '../transports/rest.js';
import { blockedBy } from './diagnostics.js';
import type { Draft } from './drafts.js';
import type {
  Change,
  ExistingSecret,
  Managed,
  OnReadError,
  SecretDeclaration,
} from '../types/index.js';

/**
 * The name and last update of every secret of one collection, or `UNREADABLE`.
 *
 * @param route - The route of the collection.
 * @param params - What the route is filled in with.
 * @param keep - What is kept of each listed secret.
 */
export async function readSecrets<Held extends ExistingSecret = ExistingSecret>(
  octokit: Octokit,
  route: string,
  params: Record<string, string>,
  onError?: OnReadError,
  keep: (listed: Held) => Held = ({ name, updated_at }) => ({ name, updated_at }) as Held,
): Promise<Held[] | typeof UNREADABLE> {
  try {
    const listed = (await paginateAll(octokit, `GET ${route}`, params)) as Held[];
    return listed.map(keep);
  } catch (error) {
    onError?.(error);
    return UNREADABLE;
  }
}

/** Whether a stored secret was last updated before `updated_since`. */
export function isStale(
  { updated_at }: Pick<ExistingSecret, 'updated_at'>,
  since: string | undefined,
): boolean {
  const due = since === undefined ? undefined : instantOf(since);
  return due !== undefined && Date.parse(updated_at) < due;
}

/**
 * Secrets are matched by name without case. A missing one is created, and one
 * that is there is sent again only when it was last updated before
 * `updated_since`. One the policy does not name is left alone, and removing one
 * has to be spelled `absent`.
 *
 * No value is read here: a change names the variable that holds it.
 *
 * @param declared - The secrets by name.
 * @param observed - The stored secrets, or `UNREADABLE`.
 * @param prefix - The plan key a secret's name follows.
 * @param payload - What a change of the named secret carries.
 */
export function planSecrets<Payload>(
  declared: Readonly<Record<string, Managed<SecretDeclaration>>> | undefined,
  observed: unknown,
  prefix: string,
  payload: (secret: string) => Payload,
  draft: Draft,
): void {
  for (const [name, declaration] of Object.entries(declared ?? {})) {
    if (declaration === null || declaration === undefined) continue;
    const { from_env: source, updated_since: since, mode } = declaration;
    const key = `${prefix}${name}`;
    const removal = mode === 'absent';
    const to = removal ? null : `value from ${source}`;
    const risk = removal ? 'destructive' : 'sensitive';

    if (observed === undefined || observed === UNREADABLE) {
      draft(key, UNREADABLE, to, {
        ...blockedBy('read.incomplete', 'could not read the existing secrets'),
        operation: 'update',
        risk,
      });
      continue;
    }
    const current = (observed as ExistingSecret[]).find((held) => sameName(held.name, name));
    const from = current ? `set ${current.updated_at}` : null;
    if (removal) {
      if (!current) continue;
      draft(key, from, null, { operation: 'delete', risk, payload: payload(current.name) });
      continue;
    }
    if (current && !isStale(current, since)) continue;
    draft(key, from, to, {
      operation: current ? 'update' : 'create',
      risk,
      payload: payload(current?.name ?? name),
      ...(source === undefined ? {} : { valueFrom: source }),
    });
  }
}

/** Why a change that sends the value of a variable cannot be made. */
export function unavailableReason(valueFrom: string): string {
  return `${valueFrom} is not set or is empty`;
}

/** A secret whose value is no longer there to send. */
export class SecretUnavailable extends Error {}

interface PublicKey {
  key_id: string;
  key: string;
}

/** Send one secret change of the collection at `route`. */
export type SecretSender = (
  route: string,
  params: Record<string, string>,
  change: Pick<Change, 'operation' | 'valueFrom'>,
  name: string,
  settings?: Record<string, unknown>,
) => Promise<void>;

/**
 * A sender that asks for the public key of a collection once, just before the
 * first write that needs it, and never for a deletion. The value is read from
 * the environment as it is sent.
 *
 * The sender throws {@link SecretUnavailable} when the value is gone, and sends
 * nothing then.
 */
export function secretSender(octokit: Octokit): SecretSender {
  const keys = new Map<string, Promise<PublicKey>>();
  const publicKey = (route: string, params: Record<string, string>): Promise<PublicKey> => {
    const scope = JSON.stringify([route, params]);
    const held = keys.get(scope) ?? readPublicKey(octokit, route, params);
    keys.set(scope, held);
    return held;
  };

  return async (route, params, change, name, settings) => {
    const one: string = `${route}/{secret_name}`;
    if (change.operation === 'delete') {
      await octokit.request(`DELETE ${one}`, { ...params, secret_name: name });
      return;
    }
    const source = change.valueFrom ?? '';
    const value = readSecret(source);
    if (value === undefined) throw new SecretUnavailable(unavailableReason(source));
    const { key, key_id } = await publicKey(route, params);
    await octokit.request(`PUT ${one}`, {
      ...params,
      secret_name: name,
      encrypted_value: await seal(value, key),
      key_id,
      ...settings,
    });
  };
}

async function readPublicKey(
  octokit: Octokit,
  route: string,
  params: Record<string, string>,
): Promise<PublicKey> {
  const asked: string = `GET ${route}/public-key`;
  const { data } = await octokit.request(asked, params);
  const { key, key_id } = (data ?? {}) as Partial<PublicKey>;
  if (typeof key !== 'string' || typeof key_id !== 'string') {
    throw new Error('GitHub answered without the public key');
  }
  return { key, key_id };
}
