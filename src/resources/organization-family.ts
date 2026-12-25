/** What the families of an organization's settings share. */

import type { Octokit } from '@octokit/rest';
import { isManaged } from '../config/resolve.js';
import { blockedBy } from './diagnostics.js';
import { isSecretPayload, sendOrganizationSecret } from './organization-secrets.js';
import { unmadeInOrganization } from './refusals.js';
import { secretSender } from './secrets.js';
import type {
  ChangeOutcome,
  ChangeProposal,
  OrganizationSecretPayload,
  OrganizationSecretStore,
  PlannedChange,
  ResourceScopes,
} from '../types/index.js';

/** Whether a value of the policy manages anything. */
export function manages(value: unknown): boolean {
  if (!isManaged(value)) return false;
  if (typeof value !== 'object' || Array.isArray(value)) return true;
  return Object.values(value as Record<string, unknown>).some(manages);
}

/** The same proposals, blocked: a personal account has no such settings. */
export function blockedForPersonalAccount<Payload>(
  proposals: ReadonlyArray<ChangeProposal<Payload>>,
  owner: string,
  settings: string,
): Array<ChangeProposal<Payload>> {
  return proposals.map((proposal) => {
    const { payload: _, waitsFor: __, ...rest } = proposal;
    return {
      ...rest,
      ...blockedBy(
        'unsupported.owner-kind',
        `"${owner}" is a personal account, which has no organization ${settings} settings`,
      ),
    } as ChangeProposal<Payload>;
  });
}

/** One family's way of sending changes to an organization. */
export interface OrganizationWrites<Payload> {
  /** Where the family keeps its secrets. */
  store: OrganizationSecretStore;
  /** Changes with the same key share one request. Each has its own without it. */
  groupOf?: (change: PlannedChange<Payload | OrganizationSecretPayload>) => string;
  /** Send a group of changes that is not about a secret. */
  send: (
    octokit: Octokit,
    org: string,
    payload: Payload,
    group: ReadonlyArray<PlannedChange<Payload | OrganizationSecretPayload>>,
  ) => Promise<void>;
}

/** Send the changes of one family and report what became of each. */
export async function applyOrganizationChanges<Payload extends { kind: string }>(
  { octokit, owner }: ResourceScopes['organization']['write'],
  changes: ReadonlyArray<PlannedChange<Payload | OrganizationSecretPayload>>,
  { store, groupOf = ({ id }) => id, send }: OrganizationWrites<Payload>,
): Promise<ChangeOutcome[]> {
  const requests = new Map<string, Array<PlannedChange<Payload | OrganizationSecretPayload>>>();
  for (const change of changes) {
    const group = groupOf(change);
    const list = requests.get(group) ?? [];
    list.push(change);
    requests.set(group, list);
  }

  const sendSecret = secretSender(octokit);
  const outcomes: ChangeOutcome[] = [];
  for (const group of requests.values()) {
    try {
      const [first] = group;
      const payload = first?.payload;
      if (!first || !payload) throw new Error('no organization setting to change');
      if (isSecretPayload(payload)) {
        await sendOrganizationSecret(octokit, sendSecret, owner, store, first, payload);
      } else {
        await send(octokit, owner, payload as Payload, group);
      }
      outcomes.push(...group.map(({ id }) => ({ id, outcome: 'applied' as const })));
    } catch (error) {
      const result = unmadeInOrganization(error);
      outcomes.push(...group.map(({ id }) => ({ id, ...result })));
    }
  }
  return outcomes;
}
