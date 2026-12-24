/** The deploy keys of a repository. */

import { fingerprint } from '../../core/fingerprint.js';
import { deployKeyParts } from '../../config/shape.js';
import { warnedBy } from '../diagnostics.js';
import { applyReplaceable, planReplaceable, readReplaceable } from '../replaceable.js';
import type {
  DeployKeyBody,
  DeployKeyPolicy,
  ReplaceableFamily,
  ReplacementPayload,
  ResourceAdapter,
  StoredEntry,
} from '../../types/index.js';

interface Observed {
  deployKeys: Array<StoredEntry<DeployKeyBody>>;
}

const PREFIX = 'deploy_keys.';

/** The type and material of a key, which its comment is not part of. */
function identityOf(line: string): string {
  const parts = deployKeyParts(line);
  return parts ? `${parts.type} ${parts.material}` : line;
}

const WRITES = warnedBy(
  'deploy-key.writes',
  'a key that can write can do what a member with admin access can',
);

const REPLACED = warnedBy(
  'deploy-key.replaced',
  'the key is removed and added again, so it stops working for a moment',
);

const family: ReplaceableFamily<DeployKeyBody> = {
  path: '/repos/{owner}/{repo}/keys',
  idName: 'key_id',
  named: 'deploy keys',
  risk: 'sensitive',
  listed: (raw) => {
    const { title, key, read_only } = raw as DeployKeyBody;
    return { title, key, read_only };
  },
  identity: ({ key }) => identityOf(key),
  same: (wanted, held) => wanted.title === held.title && wanted.read_only === held.read_only,
  describe: ({ title, read_only }) => `${title}, ${read_only ? 'read-only' : 'can write'}`,
  warning: (next, previous) => {
    if (!next.read_only && previous?.read_only !== false) return WRITES;
    return previous ? REPLACED : undefined;
  },
};

/** Only the keys the policy names are changed. */
export const deployKeys: ResourceAdapter<
  'repository',
  DeployKeyPolicy[],
  Observed,
  ReplacementPayload<DeployKeyBody>
> = {
  id: 'deploy_keys',
  scope: 'repository',
  keys: [PREFIX],
  after: [],
  requires: [],

  declared: (policy) => (policy.deploy_keys?.length ? policy.deploy_keys : undefined),

  observe: {
    parts: ['deployKeys'],
    async read({ octokit, owner, repo, failed }) {
      const held = await readReplaceable(
        octokit,
        family.path,
        { owner, repo: repo.name },
        family.listed,
        (error) => failed?.(PREFIX, error),
      );
      return { deployKeys: held };
    },
  },

  plan: ({ declared, observed }) =>
    planReplaceable(
      family,
      declared.map(({ key, title = '', read_only = true, mode }) => ({
        key: `${PREFIX}${fingerprint(key)}`,
        identity: identityOf(key),
        absent: mode === 'absent',
        body: (): DeployKeyBody => ({ title, key: key.trim(), read_only }),
      })),
      observed.deployKeys,
    ),

  apply: (context, changes) => applyReplaceable(family, context, changes),
};
