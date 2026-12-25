/** The deployment environments of a repository. */

import { UNREADABLE } from '../../config/sentinels.js';
import { applyEnvironments } from './apply.js';
import { planEnvironments } from './plan.js';
import { listEnvironments, readDetails, readReferences } from './read.js';
import { adoptEnvironments } from './adopt.js';
import type { EnvironmentPayload } from './apply.js';
import type {
  EnvironmentPolicy,
  EnvironmentReferences,
  ExistingEnvironment,
  ResourceAdapter,
} from '../../types/index.js';

interface Observed {
  environments: ExistingEnvironment[];
  environmentReferences: EnvironmentReferences;
}

export const environments: ResourceAdapter<
  'repository',
  EnvironmentPolicy[],
  Observed,
  EnvironmentPayload
> = {
  id: 'environments',
  adopt: adoptEnvironments,
  scope: 'repository',
  keys: ['environments.'],
  after: [],
  requires: [],

  declared: (policy) => (policy.environments?.length ? policy.environments : undefined),

  observe: {
    parts: ['environments', 'environmentReferences'],
    async read({ octokit, owner, repo, failed }, declared) {
      const existing = await listEnvironments(octokit, owner, repo.name, (error) =>
        failed?.('environments.', error),
      );
      const observed = {} as { [Part in keyof Observed]: Observed[Part] | typeof UNREADABLE };
      observed.environments = existing ?? UNREADABLE;
      if (!existing) return observed;
      await readDetails(octokit, owner, repo.name, declared, existing, failed);
      const references = await readReferences(octokit, owner, declared, existing);
      if (references) observed.environmentReferences = references;
      return observed;
    },
  },

  plan({ declared, observed, options }) {
    const existing = observed.environments;
    const references = observed.environmentReferences;
    return planEnvironments(declared, existing === UNREADABLE ? undefined : existing, {
      ownerKind: options.ownerKind,
      references: references === UNREADABLE ? undefined : references,
    });
  },

  apply: applyEnvironments,
};
