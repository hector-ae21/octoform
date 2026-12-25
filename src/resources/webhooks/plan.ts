/** Which changes close the difference between the declared and the stored webhooks. */

import { UNREADABLE } from '../../config/sentinels.js';
import { blockedBy, warnedBy, warnedIf } from '../diagnostics.js';
import { drafted } from '../drafts.js';
import { isStale } from '../secrets.js';
import { hookAddress } from './model.js';
import type { WebhookPayload } from './apply.js';
import type { Draft } from '../drafts.js';
import type { ExistingWebhook, Warned, WebhookPolicy } from '../../types/index.js';

/**
 * The changes of the declared webhooks, matched by URL. A stored hook the policy
 * does not name is left alone.
 *
 * @param observed - The stored hooks, or `UNREADABLE`.
 * @param prefix - The plan key a hook's URL follows.
 */
export function planWebhooks(
  declared: readonly WebhookPolicy[],
  observed: unknown,
  prefix: string,
): ReturnType<typeof drafted<WebhookPayload>> {
  return drafted<WebhookPayload>((draft) => {
    for (const wanted of declared) {
      planWebhook(wanted, observed, `${prefix}${wanted.url}`, draft);
    }
  });
}

const storedAt = (hooks: readonly ExistingWebhook[], url: string): ExistingWebhook[] =>
  hooks.filter((hook) => hookAddress(hook.url) === hookAddress(url));

function planWebhook(wanted: WebhookPolicy, observed: unknown, key: string, draft: Draft): void {
  const removal = wanted.mode === 'absent';
  if (observed === undefined || observed === UNREADABLE) {
    draft(key, UNREADABLE, removal ? null : describeWanted(wanted), {
      ...blockedBy('read.incomplete', 'could not read the existing webhooks'),
      operation: 'update',
      risk: removal ? 'destructive' : 'sensitive',
    });
    return;
  }
  const hooks = observed as ExistingWebhook[];
  let matches = storedAt(hooks, wanted.url);
  let renamedFrom: string | undefined;
  if (matches.length === 0 && !removal) {
    for (const old of wanted.rename_from ?? []) {
      matches = storedAt(hooks, old);
      if (matches.length === 0) continue;
      renamedFrom = old;
      break;
    }
  }
  const [current, another] = matches;
  if (another) {
    draft(key, 'two webhooks with this URL', removal ? null : describeWanted(wanted), {
      ...blockedBy(
        'conflict.state',
        'two stored webhooks have the declared URL, and either could be meant',
      ),
      operation: removal ? 'delete' : 'update',
      risk: removal ? 'destructive' : 'sensitive',
    });
    return;
  }

  if (removal) {
    if (!current) return;
    draft<WebhookPayload>(key, describeStored(current), null, {
      operation: 'delete',
      risk: 'destructive',
      payload: { kind: 'delete', id: current.id },
    });
  } else if (current) {
    planUpdate(wanted, current, renamedFrom, key, draft);
  } else {
    planCreation(wanted, key, draft);
  }
}

const sendsSecret = ({ secret }: WebhookPolicy): boolean =>
  secret !== undefined && secret !== null && secret.mode !== 'absent';

function describeSettings(settings: Record<string, unknown>): string {
  return Object.entries(settings)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(', ') : String(value)}`)
    .join('; ');
}

function describeWanted(wanted: WebhookPolicy): string {
  const { events, active, content_type, insecure_ssl, secret } = wanted;
  const settings = describeSettings({ events, active, content_type, insecure_ssl });
  const sent = sendsSecret(wanted) ? `secret from ${secret?.from_env}` : '';
  return [settings, sent].filter(Boolean).join('; ') || 'present';
}

const describeStored = ({ events, active }: ExistingWebhook): string =>
  describeSettings({ events, active });

const plainHttp = (url: string): boolean => new URL(url).protocol === 'http:';

const PLAIN_HTTP = warnedBy(
  'webhook.plain-http',
  'the URL is http, so what is delivered can be read on the way',
);

const UNVERIFIED = warnedBy(
  'webhook.unverified-tls',
  'the certificate of the receiver is not verified',
);

/** The warning a change of a hook carries, when its URL or TLS setting calls for one. */
function warningFor(wanted: WebhookPolicy, unverifies: boolean): Warned | undefined {
  if (plainHttp(wanted.url)) return PLAIN_HTTP;
  return unverifies ? UNVERIFIED : undefined;
}

function planCreation(wanted: WebhookPolicy, key: string, draft: Draft): void {
  const { url, events, active, content_type, insecure_ssl, secret } = wanted;
  const refused = events
    ? undefined
    : blockedBy(
        'declaration.missing',
        'declare events: GitHub would choose push for a new webhook without saying so',
      );
  draft<WebhookPayload>(key, null, describeWanted(wanted), {
    risk: 'sensitive',
    ...warnedIf(warningFor(wanted, insecure_ssl === true)),
    ...(refused ?? {
      payload: {
        kind: 'create',
        url,
        events: events ?? [],
        ...(typeof active === 'boolean' ? { active } : {}),
        ...(content_type ? { content_type } : {}),
        ...(typeof insecure_ssl === 'boolean' ? { insecure_ssl } : {}),
      },
      ...(sendsSecret(wanted) ? { valueFrom: secret?.from_env } : {}),
    }),
  });
}

const sameEvents = (first: readonly string[], second: readonly string[]): boolean =>
  JSON.stringify([...first].sort()) === JSON.stringify([...second].sort());

function planUpdate(
  wanted: WebhookPolicy,
  current: ExistingWebhook,
  renamedFrom: string | undefined,
  key: string,
  draft: Draft,
): void {
  const { url, events, active, content_type, insecure_ssl, secret } = wanted;
  const rotates =
    sendsSecret(wanted) && current.has_secret && isStale(current, secret?.updated_since);
  /**
   * Any edit moves the date a rotation is judged by, so the other changes of a
   * hook wait for the value of a rotation to be there.
   */
  const rotation = rotates ? secret?.from_env : undefined;
  const base = {
    id: current.id,
    hasSecret: current.has_secret,
    ...(rotation === undefined ? {} : { rotation }),
  };
  const change = (field: string, from: unknown, to: unknown, value: unknown): void =>
    draft<WebhookPayload>(`${key}.${field}`, from, to, {
      operation: 'update',
      risk: 'sensitive',
      ...warnedIf(warningFor(wanted, field === 'insecure_ssl' && value === true)),
      payload: { kind: 'field', ...base, field, value } as WebhookPayload,
    });

  if (renamedFrom !== undefined) change('url', renamedFrom, url, url);
  if (events && !sameEvents(current.events, events)) {
    change('events', current.events, events, events);
  }
  if (typeof active === 'boolean' && active !== current.active) {
    change('active', current.active, active, active);
  }
  if (content_type && content_type !== current.content_type) {
    change('content_type', current.content_type, content_type, content_type);
  }
  if (typeof insecure_ssl === 'boolean' && insecure_ssl !== current.insecure_ssl) {
    change('insecure_ssl', current.insecure_ssl, insecure_ssl, insecure_ssl);
  }
  planSecret(wanted, current, rotates, `${key}.secret`, draft);
}

function planSecret(
  wanted: WebhookPolicy,
  current: ExistingWebhook,
  rotates: boolean,
  key: string,
  draft: Draft,
): void {
  const { secret } = wanted;
  if (!secret) return;
  if (secret.mode === 'absent') {
    if (!current.has_secret) return;
    draft<WebhookPayload>(key, 'set', null, {
      operation: 'delete',
      risk: 'destructive',
      ...warnedIf(warningFor(wanted, false)),
      payload: {
        kind: 'unsign',
        id: current.id,
        keep: {
          url: current.url,
          content_type: current.content_type,
          insecure_ssl: current.insecure_ssl,
        },
      },
    });
    return;
  }
  if (current.has_secret && !rotates) return;
  draft<WebhookPayload>(
    key,
    current.has_secret ? `set (webhook updated ${current.updated_at})` : null,
    `value from ${secret.from_env}`,
    {
      operation: current.has_secret ? 'update' : 'create',
      risk: 'sensitive',
      ...warnedIf(warningFor(wanted, false)),
      payload: { kind: 'field', id: current.id, hasSecret: current.has_secret, field: 'secret' },
      valueFrom: secret.from_env,
    },
  );
}
