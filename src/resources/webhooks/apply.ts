/** Sending webhook changes. */

import type { Octokit } from '@octokit/rest';
import { readSecret } from '../../secrets/environment.js';
import { blockedBy } from '../diagnostics.js';
import { SecretUnavailable, unavailableReason } from '../secrets.js';
import { sslFlag } from './model.js';
import type { RawHook } from './model.js';
import type { ChangeOutcome, PlannedChange, UnattributedOutcome } from '../../types/index.js';

interface Settings {
  url: string;
  content_type?: string;
  insecure_ssl?: boolean;
}

interface Stored {
  id: number;
  /** Whether the hook held a secret when the change was planned. */
  hasSecret: boolean;
  /** The variable of a secret rotation planned for the same hook. */
  rotation?: string;
}

/** Where a change to a webhook is written. A secret is never part of it. */
export type WebhookPayload =
  | ({ kind: 'create'; events: string[]; active?: boolean } & Settings)
  | { kind: 'delete'; id: number }
  | ({ kind: 'field' } & Stored &
      (
        | { field: 'url' | 'content_type'; value: string }
        | { field: 'insecure_ssl' | 'active'; value: boolean }
        | { field: 'events'; value: string[] }
        | { field: 'secret' }
      ))
  /** Removing the secret sends the rest of the configuration whole. */
  | { kind: 'unsign'; id: number; keep: Required<Settings> };

type HookChange = PlannedChange<WebhookPayload>;

/** The routes of one collection of hooks and what they are filled in with. */
export interface HookTarget {
  path: string;
  params: Record<string, string>;
  /** What became of changes whose request was not made. */
  unmade: (error: unknown) => UnattributedOutcome;
}

/**
 * The `config` of a request. This is the only request body that carries the
 * text of a secret.
 *
 * @throws {@link SecretUnavailable} when the value is gone.
 */
function configBody(
  { url, content_type, insecure_ssl }: Partial<Settings>,
  source: string | undefined,
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    ...(url === undefined ? {} : { url }),
    ...(content_type === undefined ? {} : { content_type }),
    ...(insecure_ssl === undefined ? {} : { insecure_ssl: sslFlag(insecure_ssl) }),
  };
  if (source === undefined) return body;
  const value = readSecret(source);
  if (value === undefined) throw new SecretUnavailable(unavailableReason(source));
  return { ...body, secret: value.reveal() };
}

/** The changes of one hook share its requests; creation and removal stand alone. */
export async function applyWebhooks(
  octokit: Octokit,
  target: HookTarget,
  changes: readonly HookChange[],
): Promise<ChangeOutcome[]> {
  const hooks = new Map<string, HookChange[]>();
  for (const change of changes) {
    const payload = change.payload;
    const hook = payload && payload.kind !== 'create' ? String(payload.id) : change.id;
    const list = hooks.get(hook) ?? [];
    list.push(change);
    hooks.set(hook, list);
  }
  const outcomes: ChangeOutcome[] = [];
  for (const group of hooks.values()) outcomes.push(...(await applyHook(octokit, target, group)));
  return outcomes;
}

const isGeneral = ({ payload }: HookChange): boolean =>
  payload?.kind === 'field' && (payload.field === 'events' || payload.field === 'active');

function outcomesOf(changes: readonly HookChange[], result: UnattributedOutcome): ChangeOutcome[] {
  return changes.map(({ id }) => ({ id, ...result }) as ChangeOutcome);
}

const applied = (changes: readonly HookChange[]): ChangeOutcome[] =>
  outcomesOf(changes, { outcome: 'applied' });

/**
 * The configuration is written first and the events and activity second,
 * because the second request moves the date a secret rotation is judged by.
 */
async function applyHook(
  octokit: Octokit,
  target: HookTarget,
  group: readonly HookChange[],
): Promise<ChangeOutcome[]> {
  const [first] = group;
  const payload = first?.payload;
  /** The routes are held in variables so their typing does not fix the body's shape here. */
  const request = async (route: string, body: Record<string, unknown> = {}): Promise<unknown> =>
    (await octokit.request(route, { ...target.params, ...body })).data;

  try {
    if (!first || !payload) throw new Error('no webhook to change');
    if (payload.kind === 'create') {
      const { url, content_type, insecure_ssl, events, active } = payload;
      await request(`POST ${target.path}`, {
        name: 'web',
        config: configBody({ url, content_type, insecure_ssl }, first.valueFrom),
        events,
        ...(active === undefined ? {} : { active }),
      });
      return applied(group);
    }
    if (payload.kind === 'delete') {
      await request(`DELETE ${target.path}/{hook_id}`, { hook_id: payload.id });
      return applied(group);
    }
  } catch (error) {
    return outcomesOf(group, target.unmade(error));
  }

  const hook = payload.id;
  const config = group.filter((change) => !isGeneral(change));
  const general = group.filter(isGeneral);
  const settings: Record<string, unknown> = {};
  let source: string | undefined;
  let kept: Required<Settings> | undefined;
  for (const change of config) {
    if (change.payload?.kind === 'unsign') kept = change.payload.keep;
    else if (change.payload?.kind === 'field') {
      if (change.payload.field === 'secret') source = change.valueFrom ?? '';
      else if ('value' in change.payload) settings[change.payload.field] = change.payload.value;
    }
  }
  const rotation = group.flatMap(({ payload: held }) =>
    held?.kind === 'field' && held.rotation !== undefined ? [held.rotation] : [],
  )[0];

  try {
    /** A rotation whose value is missing was left out, and nothing else may move the date. */
    if (rotation !== undefined && readSecret(rotation) === undefined) {
      throw new SecretUnavailable(unavailableReason(rotation));
    }
    if (kept) {
      await request(`PATCH ${target.path}/{hook_id}`, {
        hook_id: hook,
        config: configBody({ ...kept, ...settings }, undefined),
      });
    } else if (config.length > 0) {
      /**
       * The body goes as `data`: a parameter named `url` would be taken for the
       * address of the request itself, which would send it to the receiver.
       */
      await request(`PATCH ${target.path}/{hook_id}/config`, {
        hook_id: hook,
        data: configBody(settings, source),
      });
    }
  } catch (error) {
    const { blocked, blockedCode } = blockedBy(
      'dependency.failed',
      'the configuration of the webhook was not written first',
    );
    return [
      ...outcomesOf(config, target.unmade(error)),
      ...(config.length === 0
        ? outcomesOf(general, target.unmade(error))
        : outcomesOf(general, { outcome: 'blocked', error: blocked, blockedCode })),
    ];
  }
  if (general.length === 0) return applied(config);

  try {
    const fields = Object.fromEntries(
      general.flatMap(({ payload: held }) =>
        held?.kind === 'field' && 'value' in held ? [[held.field, held.value]] : [],
      ),
    );
    const answer = (await request(`PATCH ${target.path}/{hook_id}`, {
      hook_id: hook,
      ...fields,
    })) as Partial<RawHook> | undefined;
    const signed =
      kept === undefined &&
      (source !== undefined ||
        group.some(({ payload: held }) => held?.kind === 'field' && held.hasSecret));
    if (signed && !answer?.config?.secret) {
      const lost = config.filter(
        ({ payload: held }) => held?.kind === 'field' && held.field === 'secret',
      );
      return [
        ...applied(config.filter((change) => !lost.includes(change))),
        ...outcomesOf([...lost, ...general], {
          outcome: 'failed',
          error:
            'GitHub removed the secret of the webhook. Declare the secret, if it is not declared, and apply again',
        }),
      ];
    }
    return applied(group);
  } catch (error) {
    return [...applied(config), ...outcomesOf(general, target.unmade(error))];
  }
}
