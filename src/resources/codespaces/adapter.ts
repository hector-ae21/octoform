/** The Codespaces secrets of a repository. */

import { drafted } from '../drafts.js';
import { applyRepositorySecrets } from '../repository-secrets.js';
import { planSecrets, readSecrets } from '../secrets.js';
import type { RepositorySecretPayload } from '../repository-secrets.js';
import type {
  CodespacesPolicy,
  Observation,
  RepoStructure,
  ResourceAdapter,
} from '../../types/index.js';

const SECRETS_PATH = '/repos/{owner}/{repo}/codespaces/secrets';

const PREFIX = 'codespaces.secrets.';

type Observed = Required<Pick<RepoStructure, 'codespacesSecrets'>>;

/** Only the secrets the policy names are changed. */
export const codespaces: ResourceAdapter<
  'repository',
  CodespacesPolicy,
  Observed,
  RepositorySecretPayload
> = {
  id: 'codespaces',
  scope: 'repository',
  keys: ['codespaces.'],
  after: [],
  requires: [],

  declared: ({ codespaces: declared }) =>
    Object.values(declared?.secrets ?? {}).some(Boolean) ? declared : undefined,

  observe: {
    parts: ['codespacesSecrets'],
    async read({ octokit, owner, repo, failed }) {
      const secrets = await readSecrets(
        octokit,
        SECRETS_PATH,
        { owner, repo: repo.name },
        (error) => failed?.(PREFIX, error),
      );
      return { codespacesSecrets: secrets } as Observation<Observed>;
    },
  },

  plan: ({ declared, observed }) =>
    drafted<RepositorySecretPayload>((draft) => {
      planSecrets<RepositorySecretPayload>(
        declared.secrets,
        observed.codespacesSecrets,
        PREFIX,
        (secret) => ({ path: SECRETS_PATH, secret }),
        draft,
      );
    }),

  apply: applyRepositorySecrets,
};
