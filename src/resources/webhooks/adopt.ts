/** Webhooks read back as configuration, without their secrets. */

import { hookAddress } from './model.js';
import type { ExistingWebhook, Omission, WebhookPolicy } from '../../types/index.js';

/** Whether a URL may hold a credential, which a configuration file must not. */
function mayHoldSecret(url: string): boolean {
  try {
    const { username, password, search, protocol } = new URL(url);
    return Boolean(username || password || search) || !/^https?:$/.test(protocol);
  } catch {
    return true;
  }
}

/**
 * The hooks that can be declared. No message names a URL, which may be the
 * secret itself.
 *
 * @param family - The policy key of the hooks, `webhooks` or
 *   `organization.webhooks`.
 */
export function declaredWebhooks(
  family: string,
  held: readonly ExistingWebhook[],
): { webhooks: WebhookPolicy[]; omitted: Omission[] } {
  const omitted: Omission[] = [];
  const webhooks: WebhookPolicy[] = [];
  const addresses = held.map((hook) => hookAddress(hook.url));
  for (const [index, hook] of held.entries()) {
    const omit = (reason: string): void => {
      omitted.push({ family, reason });
    };
    if (mayHoldSecret(hook.url)) {
      omit('one hook is left out: its URL is not one that can be written without a credential');
    } else if (
      addresses.indexOf(addresses[index] as string) !==
      addresses.lastIndexOf(addresses[index] as string)
    ) {
      omit('hooks that share a URL are left out');
    } else {
      const { url, events, active, content_type, insecure_ssl } = hook;
      webhooks.push({
        url,
        events: [...events].sort(),
        active,
        content_type: content_type === 'json' ? 'json' : 'form',
        insecure_ssl,
      });
    }
  }
  return { webhooks: webhooks.sort((a, b) => a.url.localeCompare(b.url)), omitted };
}
