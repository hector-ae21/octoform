/** The Dependabot configuration of a repository. */

import { drafted } from '../drafts.js';
import { planSecrets, readSecrets } from '../secrets.js';
import { applyRepositorySecrets } from '../repository-secrets.js';
import type { RepositorySecretPayload } from '../repository-secrets.js';
import type {
  DependabotPolicy,
  Observation,
  RepoStructure,
  ResourceAdapter,
} from '../../types/index.js';

const SECRETS_PATH = '/repos/{owner}/{repo}/dependabot/secrets';

const PREFIX = 'dependabot.secrets.';

type Observed = Required<Pick<RepoStructure, 'dependabotSecrets'>>;

/** Only the secrets the policy names are changed. */
export const dependabot: ResourceAdapter<
  'repository',
  DependabotPolicy,
  Observed,
  RepositorySecretPayload
> = {
  id: 'dependabot',
  scope: 'repository',
  keys: ['dependabot.'],
  after: [],
  requires: [],

  declared: ({ dependabot: declared }) =>
    Object.values(declared?.secrets ?? {}).some(Boolean) ? declared : undefined,

  observe: {
    parts: ['dependabotSecrets'],
    async read({ octokit, owner, repo, failed }) {
      const secrets = await readSecrets(
        octokit,
        SECRETS_PATH,
        { owner, repo: repo.name },
        (error) => failed?.(PREFIX, error),
      );
      return { dependabotSecrets: secrets } as Observation<Observed>;
    },
  },

  plan: ({ declared, observed }) =>
    drafted<RepositorySecretPayload>((draft) => {
      planSecrets<RepositorySecretPayload>(
        declared.secrets,
        observed.dependabotSecrets,
        PREFIX,
        (secret) => ({ path: SECRETS_PATH, secret }),
        draft,
      );
    }),

  apply: applyRepositorySecrets,
};
