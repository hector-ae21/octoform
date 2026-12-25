/** Webhooks, between the shape a policy declares and the one GitHub stores. */

import type { ExistingWebhook } from '../../types/index.js';

/** The form two spellings of one URL share. */
export function hookAddress(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

/** A hook as GitHub lists it. */
export interface RawHook {
  id: number;
  active?: boolean;
  events?: string[];
  updated_at: string;
  config?: {
    url?: string;
    content_type?: string;
    insecure_ssl?: string | number;
    secret?: string;
  };
}

/**
 * What is kept of a listed hook. The masked secret is dropped: only whether one
 * is stored is remembered.
 */
export function readHook({ id, active, events, updated_at, config }: RawHook): ExistingWebhook {
  return {
    id,
    url: config?.url ?? '',
    events: events ?? [],
    active: active ?? true,
    content_type: config?.content_type ?? 'form',
    insecure_ssl: String(config?.insecure_ssl ?? '0') === '1',
    has_secret: Boolean(config?.secret),
    updated_at,
  };
}

/** How GitHub writes `insecure_ssl`. */
export const sslFlag = (insecure: boolean): '0' | '1' => (insecure ? '1' : '0');
