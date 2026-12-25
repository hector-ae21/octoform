/** The environments of a repository read back as configuration. */

import { UNREADABLE } from '../../config/sentinels.js';
import { omitting, stated, unreadOmission } from '../adoption.js';
import { listEnvironments, readDetails } from './read.js';
import type {
  Adoption,
  AdoptionContexts,
  DeploymentSource,
  EnvironmentPolicy,
  ExistingEnvironment,
  Omission,
  PolicySet,
} from '../../types/index.js';

const byName = (first: string, second: string): number => first.localeCompare(second);

/** What may deploy, or nothing when the patterns that say so could not be read. */
function source(environment: ExistingEnvironment): DeploymentSource | undefined {
  if (!environment.protection || environment.protection === UNREADABLE) return undefined;
  const branches = environment.protection.deployment_branch_policy;
  if (branches === null) return 'any';
  if (!branches.custom_branch_policies) {
    return branches.protected_branches ? 'protected_branches' : undefined;
  }
  const patterns = environment.patterns;
  if (patterns === undefined || patterns === UNREADABLE) return undefined;
  const named = (type: 'branch' | 'tag'): string[] =>
    patterns
      .filter((pattern) => pattern.type === type)
      .map((pattern) => pattern.name)
      .sort(byName);
  return { branches: named('branch'), tags: named('tag') };
}

function declaredEnvironment(
  environment: ExistingEnvironment,
  omitted: Omission[],
): EnvironmentPolicy {
  const family = `environments.${environment.name}`;
  const reviewers =
    environment.reviewers === UNREADABLE ? undefined : [...environment.reviewers].sort(byName);
  if (reviewers === undefined) omitted.push(unreadOmission(`${family}.reviewers`));
  const teams = [...(environment.team_reviewers ?? [])].sort(byName);
  const protection =
    !environment.protection || environment.protection === UNREADABLE
      ? undefined
      : environment.protection;
  if (protection === undefined) omitted.push(unreadOmission(`${family}.protection`));
  const deploy = source(environment);
  if (protection && deploy === undefined) {
    omitted.push(unreadOmission(`${family}.deploy_from`));
  }
  const apps = environment.protection_apps;
  if (apps === UNREADABLE) omitted.push(unreadOmission(`${family}.protection_apps`));
  const reviewed = (reviewers?.length ?? 0) + teams.length > 0;

  return {
    name: environment.name,
    ...stated({
      reviewers,
      team_reviewers: teams,
      prevent_self_review: reviewed ? protection?.prevent_self_review : undefined,
      wait_minutes: protection?.wait_timer,
      deploy_from: deploy,
      protection_apps:
        apps === undefined || apps === UNREADABLE
          ? undefined
          : apps.map((app) => app.slug).sort(byName),
    }),
  };
}

export async function adoptEnvironments({
  octokit,
  owner,
  repo,
}: AdoptionContexts['repository']): Promise<Adoption<PolicySet>> {
  const omitted: Omission[] = [];
  const existing = await listEnvironments(
    octokit,
    owner,
    repo.name,
    omitting(omitted, 'environments'),
  );
  if (!existing?.length) return { omitted };

  /** Asks for the patterns of the environments that have them, and for the protection apps. */
  const asked = existing.map(({ name, protection }): EnvironmentPolicy => {
    const custom =
      protection !== undefined &&
      protection !== UNREADABLE &&
      protection.deployment_branch_policy?.custom_branch_policies === true;
    return { name, protection_apps: [], ...(custom ? { deploy_from: {} } : {}) };
  });
  await readDetails(octokit, owner, repo.name, asked, existing, () => undefined);

  const environments = [...existing]
    .sort((a, b) => byName(a.name, b.name))
    .map((environment) => declaredEnvironment(environment, omitted));
  return { policy: { environments }, omitted };
}
