/** The deployment environments of a repository. */

import { UNREADABLE } from '../../config/sentinels.js';
import { nameKey, sameName } from '../../core/names.js';
import { attempt } from '../outcomes.js';
import { listEnvironments } from './read.js';
import { resolveReviewers } from './reviewers.js';
import type {
  ChangeProposal,
  EnvironmentPolicy,
  EnvironmentProtection,
  ExistingEnvironment,
  ResourceAdapter,
} from '../../types/index.js';

interface Observed {
  environments: ExistingEnvironment[];
}

interface Payload {
  environment: EnvironmentPolicy;
  /** What the environment enforces and no policy declares. */
  keep?: EnvironmentProtection;
}

/**
 * Environments are created when missing and their reviewers corrected, but an
 * environment nobody declared is left alone: this is not the place to discover
 * that a deployment target somebody set up by hand has disappeared.
 *
 * An environment guarded by a team rather than a user is a third case, neither
 * matching nor safely correctable: octoform cannot resolve a team the way it
 * resolves a user login (see `resolveReviewers` in github/apply.ts), so it is
 * reported as blocked instead of being read as "no reviewers" — which would
 * make a normal-looking change quietly replace the team's protection.
 */
function planEnvironments(
  declarations: readonly EnvironmentPolicy[],
  existing: ExistingEnvironment[] | undefined,
): Array<ChangeProposal<Payload>> {
  const changes: Array<ChangeProposal<Payload>> = [];
  const unreadableProtection =
    'could not read the protection this environment has, which updating its reviewers would have to keep';

  for (const declared of declarations) {
    const key = `environments.${declared.name}`;
    if (existing === undefined) {
      changes.push({
        key,
        from: UNREADABLE,
        to: describeEnvironment(declared),
        blocked: 'could not read the existing environments',
      });
      continue;
    }

    const current = existing.find((e) => sameName(e.name, declared.name));
    if (!current) {
      changes.push({
        key,
        from: null,
        to: describeEnvironment(declared),
        payload: { environment: declared },
      });
      continue;
    }

    if (current.reviewers === UNREADABLE) {
      changes.push({
        key,
        from: UNREADABLE,
        to: describeEnvironment(declared),
        blocked:
          current.protection === UNREADABLE
            ? unreadableProtection
            : 'has a team as a required reviewer — octoform only resolves users, and comparing would risk replacing the team',
      });
      continue;
    }

    const reviewers = current.reviewers;
    const wanted = (declared.reviewers ?? []).map(
      (login) => reviewers.find((held) => sameName(held, login)) ?? login,
    );
    if (sameNames(reviewers, wanted)) continue;

    const named = { ...declared, name: current.name };
    const environment = declared.reviewers ? { ...named, reviewers: wanted } : named;
    const update = {
      key,
      from: describeExistingEnvironment(reviewers),
      to: describeEnvironment(environment),
    };
    if (current.protection === undefined || current.protection === UNREADABLE) {
      changes.push({ ...update, blocked: unreadableProtection });
      continue;
    }
    changes.push({ ...update, payload: { environment, keep: current.protection } });
  }
  return changes;
}

function describeEnvironment(environment: EnvironmentPolicy): string {
  return environment.reviewers?.length
    ? `reviewers: ${environment.reviewers.join(', ')}`
    : 'no required reviewers';
}

function describeExistingEnvironment(reviewers: string[]): string {
  return reviewers.length ? `reviewers: ${reviewers.join(', ')}` : 'no required reviewers';
}

/** Whether two lists name the same logins, in any order. */
function sameNames(first: readonly string[], second: readonly string[]): boolean {
  const sorted = (names: readonly string[]): string => names.map(nameKey).sort().join('\n');
  return first.length === second.length && sorted(first) === sorted(second);
}

export const environments: ResourceAdapter<'repository', EnvironmentPolicy[], Observed, Payload> = {
  id: 'environments',
  scope: 'repository',
  keys: ['environments.'],
  after: [],
  requires: [],

  declared: (policy) => (policy.environments?.length ? policy.environments : undefined),

  observe: {
    parts: ['environments'],
    async read({ octokit, owner, repo }) {
      return { environments: (await listEnvironments(octokit, owner, repo.name)) ?? UNREADABLE };
    },
  },

  plan({ declared, observed }) {
    const existing = observed.environments;
    return planEnvironments(declared, existing === UNREADABLE ? undefined : existing).map(
      (change) => ({ ...change, risk: 'sensitive' as const }),
    );
  },

  async apply({ octokit, owner, repo }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          const { payload } = change;
          if (!payload) throw new Error('no environment to create');
          const reviewers = await resolveReviewers(octokit, payload.environment.reviewers ?? []);
          /**
           * GitHub does not document what this endpoint does with an omitted
           * setting, so what nothing declares is sent back.
           */
          await octokit.request('PUT /repos/{owner}/{repo}/environments/{environment_name}', {
            owner,
            repo,
            environment_name: payload.environment.name,
            reviewers,
            ...payload.keep,
          });
        }),
      );
    }
    return outcomes;
  },
};
