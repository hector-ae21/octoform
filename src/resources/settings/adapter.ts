/**
 * The settings of a repository that its update endpoint takes, together with
 * the ones GitHub serves from endpoints of their own.
 */

import { UNREADABLE } from '../../config/sentinels.js';
import { workflowsMatching } from '../workflows.js';
import { applySettings, writeOrder } from './apply.js';
import { ARCHIVE_KEY, SCALAR_GROUPS } from './keys.js';
import { planRename, planScalars } from './plan.js';
import type { SettingsPayload } from './apply.js';
import type { ChangeProposal, PolicySet, ResourceAdapter, Risk } from '../../types/index.js';

type Declared = Pick<PolicySet, 'features' | 'merge' | 'security' | 'repo'>;

interface Observed {
  workflowsUploadingCodeScanning?: string[];
}

const SENSITIVE = new Set(['repo.visibility', ARCHIVE_KEY, 'repo.name']);

/**
 * Publishing is destructive, since what was private cannot be made private
 * again. Turning a `security.` protection off is sensitive.
 */
function riskOf({ key, to }: ChangeProposal): Risk {
  if (key === 'repo.visibility' && to === 'public') return 'destructive';
  if (key.startsWith('security.') && to === false) return 'sensitive';
  return SENSITIVE.has(key) ? 'sensitive' : 'normal';
}

export const settings: ResourceAdapter<'repository', Declared, Observed, SettingsPayload> = {
  id: 'settings',
  scope: 'repository',
  keys: SCALAR_GROUPS.map((group) => `${group}.`),
  after: [],
  requires: [],

  declared({ features, merge, security, repo }) {
    if (!features && !merge && !security && !repo) return undefined;
    return { features, merge, security, repo };
  },

  observe: {
    parts: ['workflowsUploadingCodeScanning'],
    async read({ octokit, owner, repo, failed }, declared) {
      if (declared.security?.code_scanning_default_setup !== true) return undefined;
      const uploading = await workflowsMatching(
        octokit,
        owner,
        repo.name,
        /github\/codeql-action\/(analyze|upload-sarif)/,
        (error) => failed?.('security.code_scanning_default_setup', error),
      );
      return { workflowsUploadingCodeScanning: uploading ?? UNREADABLE };
    },
  },

  plan({ declared, observed, target }) {
    const workflows = observed.workflowsUploadingCodeScanning;
    const changes: ChangeProposal[] = [];
    planScalars(target, declared, workflows === UNREADABLE ? undefined : workflows, changes);
    planRename(target, declared, changes);
    return (changes as Array<ChangeProposal<SettingsPayload>>).map((change) => ({
      ...change,
      risk: riskOf(change),
    }));
  },

  sequence: writeOrder,
  apply: applySettings,
};
