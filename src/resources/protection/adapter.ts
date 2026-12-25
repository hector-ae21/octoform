/**
 * Classic branch protection and repository rulesets, one family because one
 * branch must not be governed by both.
 */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { identityKey, namesToResolve } from '../rules/identity.js';
import { attempt } from '../outcomes.js';
import { sendBranchProtection, sendRuleset } from './apply.js';
import { planBranchProtection } from './branch-plan.js';
import { refuseOverlappingProtection } from './overlap.js';
import { resolveIdentities } from '../rules/resolve.js';
import { listRulesets, readBranchProtection } from './read.js';
import { planRulesets } from './ruleset-plan.js';
import { adoptProtection } from './adopt.js';
import type { BranchPayload, RulesetPayload } from './apply.js';
import type {
  BranchProtectionPolicy,
  BranchProtectionSettings,
  ChangeProposal,
  Observation,
  RepoStructure,
  ResourceAdapter,
  RulesetPolicy,
} from '../../types/index.js';

interface Declared {
  branch_protection?: BranchProtectionPolicy[];
  rulesets?: RulesetPolicy[];
  /** The branches the same policy ensures exist. */
  ensured: string[];
  /** The name the default branch is declared to have. */
  renamedTo?: string;
}

type Observed = Pick<
  RepoStructure,
  'rulesets' | 'resolved' | 'movedRepositories' | 'branchProtection'
>;

type Payload = BranchPayload | RulesetPayload;

export const protection: ResourceAdapter<'repository', Declared, Observed, Payload> = {
  id: 'protection',
  adopt: adoptProtection,
  scope: 'repository',
  keys: ['branch_protection.', 'rulesets.'],
  after: [],
  requires: [
    {
      dependent: 'rulesets.',
      requires: 'default_branch.name',
      because: 'it targets branches by name and the default branch was not renamed',
    },
    {
      dependent: 'branch_protection.',
      requires: 'ensure_branches.',
      because: 'it protects a branch that was not created',
    },
  ],

  declared(policy) {
    const { branch_protection, rulesets } = policy;
    if (!branch_protection?.length && !rulesets?.length) return undefined;
    const renamedTo = policy.default_branch?.name;
    return {
      ...(isManaged(renamedTo) ? { renamedTo } : {}),
      ...(branch_protection?.length ? { branch_protection } : {}),
      ...(rulesets?.length ? { rulesets } : {}),
      ensured: policy.ensure_branches ?? [],
    };
  },

  observe: {
    parts: ['rulesets', 'resolved', 'movedRepositories', 'branchProtection'],
    async read({ octokit, owner, repo, failed }, declared) {
      const observed: Observation<Observed> = {};
      if (declared.rulesets) {
        const rulesets = await listRulesets(octokit, owner, repo.name, (error) =>
          failed?.('rulesets.', error),
        );
        observed.rulesets = rulesets ?? UNREADABLE;
        const repository = `${owner}/${repo.name}`;
        const names = namesToResolve(declared, repository);
        const unresolved = new Map<string, unknown>();
        if (names.length > 0) {
          const moved: Record<string, string> = {};
          observed.resolved = await resolveIdentities(
            octokit,
            owner,
            names,
            (error, resolvable) => unresolved.set(identityKey(resolvable), error),
            (resolvable, now) => {
              moved[resolvable.name] = now;
            },
          );
          observed.movedRepositories = moved;
        }
        for (const ruleset of declared.rulesets) {
          for (const resolvable of namesToResolve({ rulesets: [ruleset] }, repository)) {
            const key = identityKey(resolvable);
            if (unresolved.has(key)) failed?.(`rulesets.${ruleset.name}`, unresolved.get(key));
          }
        }
      }
      if (declared.branch_protection) {
        const entries = await Promise.all(
          declared.branch_protection.map(
            async (wanted) =>
              [
                wanted.branch,
                await readBranchProtection(octokit, owner, repo.name, wanted.branch, (error) =>
                  failed?.('branch_protection.', error),
                ),
              ] as const,
          ),
        );
        /** A branch that does not exist is left out, not recorded as unprotected. */
        observed.branchProtection = entries.every(([, held]) => held !== UNREADABLE)
          ? Object.fromEntries(
              entries.filter(
                (entry): entry is readonly [string, BranchProtectionSettings | null] =>
                  entry[1] !== undefined && entry[1] !== UNREADABLE,
              ),
            )
          : UNREADABLE;
      }
      return observed;
    },
  },

  plan({ declared, observed, owner, target, options }) {
    const readable = <T>(value: T | typeof UNREADABLE): T | undefined =>
      value === UNREADABLE ? undefined : value;
    const changes: ChangeProposal[] = [];
    if (declared.branch_protection) {
      planBranchProtection(
        declared.branch_protection,
        readable(observed.branchProtection),
        declared.ensured,
        changes,
        declared.renamedTo === target.default_branch ? undefined : declared.renamedTo,
      );
    }
    if (declared.rulesets) {
      planRulesets(
        declared.rulesets,
        {
          rulesets: readable(observed.rulesets),
          resolved: readable(observed.resolved),
          movedRepositories: readable(observed.movedRepositories),
        },
        target,
        `${owner}/${target.name}`,
        options,
        changes,
      );
    }
    refuseOverlappingProtection(declared, target.default_branch, changes);
    return (changes as Array<ChangeProposal<Payload>>).map((change) => ({
      ...change,
      risk: 'sensitive' as const,
    }));
  },

  async apply(context, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, () =>
          change.key.startsWith('rulesets.')
            ? sendRuleset(context, change.payload as RulesetPayload | undefined)
            : sendBranchProtection(context, change.payload as BranchPayload | undefined),
        ),
      );
    }
    return outcomes;
  },
};
