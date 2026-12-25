/**
 * The settings of a repository that its update endpoint takes, together with
 * the ones GitHub serves from endpoints of their own.
 */

import { UNREADABLE } from '../../config/sentinels.js';
import { workflowsMatching } from '../workflows.js';
import { applySettings, writeOrder } from './apply.js';
import { ARCHIVE_KEY, SCALAR_GROUPS } from './keys.js';
import { planRename, planScalars } from './plan.js';
import { planSecurity } from './security.js';
import { lookupReviewers } from './reviewers.js';
import { adoptSettings } from './adopt.js';
import type {
  BypassReviewerLookup,
  ChangeProposal,
  PolicySet,
  RepoDetail,
  RepoState,
  ResourceAdapter,
  Risk,
  SettingsPayload,
} from '../../types/index.js';

type Declared = Pick<PolicySet, 'features' | 'merge' | 'security' | 'repo'>;

interface Observed {
  workflowsUploadingCodeScanning?: string[];
  bypassReviewerLookup?: BypassReviewerLookup;
}

const SENSITIVE = new Set(['repo.visibility', ARCHIVE_KEY, 'repo.name']);

/** Products that use paid licences on a repository that is not public. */
const PRODUCTS = new Set(['security.advanced_security', 'security.code_security']);

/**
 * Whether a repository stops being public with a product on, stored or
 * declared, that is free only while it is.
 */
function startsPaying(
  { key, to }: ChangeProposal,
  target: Pick<RepoState, 'visibility'> & Pick<RepoDetail, 'settings'>,
  security: Declared['security'],
): boolean {
  return (
    key === 'repo.visibility' &&
    target.visibility === 'public' &&
    to !== 'public' &&
    [...PRODUCTS].some(
      (product) =>
        target.settings[product] === true ||
        security?.[product.slice('security.'.length) as 'code_security'] === true,
    )
  );
}

/**
 * Publishing is destructive, since what was private cannot be made private
 * again. Turning a `security.` protection off is sensitive.
 */
function riskOf({ key, to }: ChangeProposal, visibility: RepoState['visibility']): Risk {
  if (key === 'repo.visibility' && to === 'public') return 'destructive';
  if (SENSITIVE.has(key) || (key.startsWith('security.') && to === false)) return 'sensitive';
  return PRODUCTS.has(key) && visibility !== 'public' ? 'cost' : 'normal';
}

export const settings: ResourceAdapter<'repository', Declared, Observed, SettingsPayload> = {
  id: 'settings',
  adopt: adoptSettings,
  scope: 'repository',
  keys: SCALAR_GROUPS.map((group) => `${group}.`),
  after: [],
  requires: [],

  declared({ features, merge, security, repo }) {
    if (!features && !merge && !security && !repo) return undefined;
    return { features, merge, security, repo };
  },

  observe: {
    parts: ['workflowsUploadingCodeScanning', 'bypassReviewerLookup'],
    async read({ octokit, owner, repo, failed }, declared) {
      const reviewers = declared.security?.secret_scanning_bypass_reviewers;
      const lookup = reviewers
        ? await lookupReviewers(octokit, owner, reviewers, (error) =>
            failed?.('security.secret_scanning_bypass_reviewers', error),
          )
        : undefined;
      const held = lookup === undefined ? {} : { bypassReviewerLookup: lookup };
      if (declared.security?.code_scanning_default_setup !== true) return held;
      const uploading = await workflowsMatching(
        octokit,
        owner,
        repo.name,
        /github\/codeql-action\/(analyze|upload-sarif)/,
        (error) => failed?.('security.code_scanning_default_setup', error),
      );
      return { ...held, workflowsUploadingCodeScanning: uploading ?? UNREADABLE };
    },
  },

  plan({ declared, observed, target, options }) {
    const workflows = observed.workflowsUploadingCodeScanning;
    const changes: ChangeProposal[] = [];
    planScalars(target, declared, workflows === UNREADABLE ? undefined : workflows, changes);
    planRename(target, declared, changes);
    const proposals = (changes as Array<ChangeProposal<SettingsPayload>>).map((change) => ({
      ...change,
      risk: startsPaying(change, target, declared.security)
        ? ('cost' as const)
        : riskOf(change, target.visibility),
    }));
    if (declared.security) {
      const lookup = observed.bypassReviewerLookup ?? UNREADABLE;
      planSecurity(declared.security, target, lookup, options.ownerKind, proposals);
    }
    return proposals;
  },

  sequence: writeOrder,
  apply: applySettings,
};
