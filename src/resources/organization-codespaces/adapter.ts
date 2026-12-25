/** The Codespaces secrets of an organization. */

import { UNREADABLE } from '../../config/sentinels.js';
import { drafted } from '../drafts.js';
import {
  applyOrganizationChanges,
  blockedForPersonalAccount,
  manages,
} from '../organization-family.js';
import {
  CODESPACES_SECRETS,
  planOrganizationSecrets,
  readOrganizationSecrets,
} from '../organization-secrets.js';
import { lookUpRepositories } from '../selected-repositories.js';
import type {
  Observation,
  OrganizationCodespacesPolicy,
  OrganizationSecretPayload,
  OrganizationState,
  ResourceAdapter,
} from '../../types/index.js';

type Part = Extract<keyof OrganizationState, `codespaces${string}`>;

type Observed = Required<Pick<OrganizationState, Part>>;

function planned(
  declared: OrganizationCodespacesPolicy,
  observed: OrganizationState,
): ReturnType<typeof drafted<OrganizationSecretPayload>> {
  return drafted<OrganizationSecretPayload>((draft) => {
    planOrganizationSecrets(
      declared.secrets,
      observed.codespacesSecrets,
      observed.codespacesRepositoryIds,
      CODESPACES_SECRETS,
      draft,
    );
  });
}

/** Only the secrets the policy names are read and changed. */
export const organizationCodespaces: ResourceAdapter<
  'organization',
  OrganizationCodespacesPolicy,
  Observed,
  OrganizationSecretPayload
> = {
  id: 'organization_codespaces',
  scope: 'organization',
  keys: ['organization.codespaces.'],
  after: [],
  requires: [],

  declared: ({ codespaces }) => (codespaces && manages(codespaces) ? codespaces : undefined),

  observe: {
    parts: ['codespacesSecrets', 'codespacesRepositoryIds'],
    async read({ octokit, owner, failed }, declared) {
      const state: OrganizationState = {};
      const wanted = declared.secrets ?? {};
      const secrets = await readOrganizationSecrets(
        octokit,
        owner,
        CODESPACES_SECRETS,
        wanted,
        failed,
      );
      if (secrets !== UNREADABLE) state.codespacesSecrets = secrets;
      const ids = await lookUpRepositories(
        octokit,
        owner,
        Object.values(wanted).flatMap((secret) => secret?.repositories ?? []),
        (state.codespacesSecrets ?? []).flatMap(({ repositories }) =>
          Array.isArray(repositories) ? repositories : [],
        ),
      );
      if (ids) state.codespacesRepositoryIds = ids;
      return state as Observation<Observed>;
    },
  },

  plan({ declared, observed, owner, options }) {
    if (options.ownerKind === 'user') {
      return blockedForPersonalAccount(planned(declared, {}), owner, 'Codespaces');
    }
    const held = Object.fromEntries(
      Object.entries(observed).filter(([, value]) => value !== UNREADABLE),
    ) as OrganizationState;
    return planned(declared, held);
  },

  apply: (context, changes) =>
    applyOrganizationChanges<never>(context, changes, {
      store: CODESPACES_SECRETS,
      send: () => Promise.reject(new Error('no Codespaces setting besides secrets')),
    }),
};
