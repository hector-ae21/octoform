/**
 * Secrets an organization holds for its repositories. Every such store has the
 * same routes under its own base path.
 */

import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../config/sentinels.js';
import { findName, sameName } from '../core/names.js';
import { isManaged } from '../config/resolve.js';
import { blockedBy } from './diagnostics.js';
import { isStale, readSecrets } from './secrets.js';
import {
  namesOf,
  planRepositories,
  readRepositories,
  resolvedRepositories,
} from './selected-repositories.js';
import type { Draft } from './drafts.js';
import type { SecretSender } from './secrets.js';
import type {
  Blocked,
  Change,
  ExistingOrganizationSecret,
  Managed,
  NameLookup,
  OrganizationSecretDeclaration,
  OrganizationSecretPayload,
  OrganizationSecretStore,
  OrganizationVisibility,
} from '../types/index.js';

/** The Actions secrets of an organization. */
export const ACTIONS_SECRETS: OrganizationSecretStore = {
  path: '/orgs/{org}/actions/secrets',
  prefix: 'organization.actions.secrets.',
};

/** The Dependabot secrets of an organization. */
export const DEPENDABOT_SECRETS: OrganizationSecretStore = {
  path: '/orgs/{org}/dependabot/secrets',
  prefix: 'organization.dependabot.secrets.',
};

/** The Codespaces secrets of an organization. */
export const CODESPACES_SECRETS: OrganizationSecretStore = {
  path: '/orgs/{org}/codespaces/secrets',
  prefix: 'organization.codespaces.secrets.',
};

type Declared = Readonly<Record<string, Managed<OrganizationSecretDeclaration>>>;

type Failed = (claim: string, error: unknown) => void;

/**
 * The stored secrets, each with its repositories where the policy keeps a
 * selection that GitHub already holds, or `UNREADABLE`.
 */
export async function readOrganizationSecrets(
  octokit: Octokit,
  org: string,
  store: OrganizationSecretStore,
  declared: Declared,
  failed?: Failed,
): Promise<ExistingOrganizationSecret[] | typeof UNREADABLE> {
  const secrets = await readSecrets(
    octokit,
    store.path,
    { org },
    (error) => failed?.(store.prefix, error),
    ({ name, updated_at, visibility }: ExistingOrganizationSecret): ExistingOrganizationSecret => ({
      name,
      updated_at,
      visibility,
    }),
  );
  if (secrets === UNREADABLE) return UNREADABLE;
  for (const secret of secrets) {
    const name = findName(Object.keys(declared), secret.name);
    const wanted = name ? declared[name] : undefined;
    if (!wanted || wanted.mode === 'absent') continue;
    if (secret.visibility !== 'selected') continue;
    if ((wanted.visibility ?? 'selected') !== 'selected') continue;
    secret.repositories = await readRepositories(
      octokit,
      `${store.path}/{secret_name}/repositories`,
      { org, secret_name: secret.name },
      (error) => {
        failed?.(`${store.prefix}${name}`, error);
        failed?.(`${store.prefix}${name}.repositories`, error);
      },
    );
  }
  return secrets;
}

/** Who can use a secret, as one phrase. */
function describeAccess(visibility: string, names: readonly string[] | undefined): string {
  if (visibility !== 'selected' || !names) return visibility;
  return `${visibility}: ${names.join(', ') || 'none'}`;
}

/**
 * The changes of the secrets of one store. A request that sends a value also
 * carries who can use it, so a value never reaches a repository the same policy
 * takes off the list. A list is changed on its own only when no value is sent.
 *
 * @param observed - The stored secrets, or `UNREADABLE`.
 * @param lookups - What the declared repository names resolved to.
 */
export function planOrganizationSecrets(
  declared: Declared | undefined,
  observed: unknown,
  lookups: Readonly<Record<string, NameLookup>> | undefined,
  store: OrganizationSecretStore,
  draft: Draft,
): void {
  for (const [name, declaration] of Object.entries(declared ?? {})) {
    if (!isManaged(declaration)) continue;
    const key = `${store.prefix}${name}`;
    const { from_env: source, mode, repositories } = declaration;
    const visibility = isManaged(declaration.visibility) ? declaration.visibility : undefined;
    const removal = mode === 'absent';

    if (observed === undefined || observed === UNREADABLE) {
      const access = visibility ? `, ${describeAccess(visibility, repositories)}` : '';
      draft(key, UNREADABLE, removal ? null : `value from ${source}${access}`, {
        ...blockedBy('read.incomplete', 'could not read the existing secrets'),
        operation: 'update',
        risk: removal ? 'destructive' : 'sensitive',
      });
      continue;
    }
    const current = (observed as ExistingOrganizationSecret[]).find((held) =>
      sameName(held.name, name),
    );
    if (removal) {
      if (!current) continue;
      draft<OrganizationSecretPayload>(key, describeStored(current), null, {
        operation: 'delete',
        risk: 'destructive',
        payload: { kind: 'secret', name: current.name },
      });
    } else if (
      !current ||
      isStale(current, declaration.updated_since) ||
      (visibility !== undefined && visibility !== current.visibility)
    ) {
      planValue(key, current?.name ?? name, declaration, current, lookups, draft);
    } else if (repositories) {
      planRepositories<OrganizationSecretPayload>(
        `${key}.repositories`,
        repositories,
        current.visibility === 'selected' ? (current.repositories ?? UNREADABLE) : null,
        lookups,
        (ids) => ({ kind: 'secretRepositories', name: current.name, ids }),
        draft,
        current.visibility === 'selected' ? {} : { refused: needsSelected() },
      );
    }
  }
}

function describeStored({
  updated_at,
  visibility,
  repositories,
}: ExistingOrganizationSecret): string {
  const names = Array.isArray(repositories) ? namesOf(repositories) : undefined;
  return `set ${updated_at}, ${describeAccess(visibility, names)}`;
}

const needsSelected = (): Blocked =>
  blockedBy(
    'declaration.missing',
    'declare visibility: selected for the secret to take a list of repositories',
  );

/** One change that sends the value, with who can use it once it is sent. */
function planValue(
  key: string,
  name: string,
  declaration: OrganizationSecretDeclaration,
  current: ExistingOrganizationSecret | undefined,
  lookups: Readonly<Record<string, NameLookup>> | undefined,
  draft: Draft,
): void {
  const { from_env: source, repositories } = declaration;
  const visibility =
    declaration.visibility ?? (current?.visibility as OrganizationVisibility | undefined);
  const kept = Array.isArray(current?.repositories) ? current.repositories : undefined;

  let ids: number[] | undefined;
  let refused: Blocked | undefined;
  if (visibility === undefined) {
    refused = blockedBy(
      'declaration.missing',
      'declare visibility: GitHub needs one for a new secret',
    );
  } else if (visibility !== 'selected') {
    if (repositories) refused = needsSelected();
  } else if (repositories) {
    const found = resolvedRepositories(repositories, lookups);
    if ('refused' in found) refused = found.refused;
    else ids = found.ids;
  } else if (kept) {
    ids = kept.map(({ id }) => id);
  } else {
    refused = blockedBy('read.incomplete', 'could not read the selected repositories');
  }

  const names = repositories ?? (kept ? namesOf(kept) : undefined);
  const access = visibility ? `, ${describeAccess(visibility, names)}` : '';
  draft<OrganizationSecretPayload>(
    key,
    current ? describeStored(current) : null,
    `value from ${source}${access}`,
    {
      operation: current ? 'update' : 'create',
      risk: 'sensitive',
      ...(refused ?? {
        payload: { kind: 'secret', name, visibility, ...(ids ? { ids } : {}) },
        ...(source === undefined ? {} : { valueFrom: source }),
      }),
    },
  );
}

/** Whether a payload is that of an organization secret. */
export function isSecretPayload(payload: { kind: string }): payload is OrganizationSecretPayload {
  return payload.kind === 'secret' || payload.kind === 'secretRepositories';
}

/** Send one secret change of a store. */
export async function sendOrganizationSecret(
  octokit: Octokit,
  send: SecretSender,
  org: string,
  store: OrganizationSecretStore,
  change: Pick<Change, 'operation' | 'valueFrom'>,
  payload: OrganizationSecretPayload,
): Promise<void> {
  if (payload.kind === 'secretRepositories') {
    const route: string = `PUT ${store.path}/{secret_name}/repositories`;
    await octokit.request(route, {
      org,
      secret_name: payload.name,
      selected_repository_ids: payload.ids,
    });
    return;
  }
  await send(store.path, { org }, change, payload.name, {
    visibility: payload.visibility,
    ...(payload.ids ? { selected_repository_ids: payload.ids } : {}),
  });
}
