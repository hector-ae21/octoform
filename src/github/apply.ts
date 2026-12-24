import { readFileSync } from 'node:fs';
import type { Octokit } from '@octokit/rest';
import { graphqlRequest } from '../transports/graphql.js';
import { blockedByPrerequisite, orderByDependency } from '../core/dependencies.js';
import { RESOURCES } from '../resources/index.js';
import { applyResources } from '../resources/engine.js';
import { attempt, describeError } from '../resources/outcomes.js';
import { protectionBody } from '../core/branch-protection.js';
import { REVOKED, grantLevel, invitationLevel } from '../core/access.js';
import { ORGANIZATION_FIELDS } from '../core/organization.js';
import { batchPropertyValues } from '../core/properties.js';
import { repositoryConditions } from '../core/organization-rulesets.js';
import { restoreContext } from '../core/identity.js';
import { errorStatus } from '../transports/errors.js';
import { deletePropertySchema, putPropertySchema, setPropertyValues } from './client.js';
import type { RuleContext } from '../core/rulesets.js';
import { rulesetBody } from '../core/rulesets.js';
import type {
  AppliedChange,
  BranchProtectionPolicy,
  ExistingBranchProtection,
  Change,
  ApplyRun,
  EnvironmentPolicy,
  EnvironmentProtection,
  ExistingRuleset,
  FilePolicy,
  OrganizationRulesetPolicy,
  RulesetPolicy,
  StoredRuleContext,
} from '../types/index.js';

export { applyPropertyValues } from '../resources/properties/values.js';
export type { AppliedChange } from '../types/index.js';

/**
 * Apply every change `plan` found for one repository that is not blocked.
 *
 * Grouped by the endpoint each key actually belongs to, not one call per
 * setting: everything that fits in the repository PATCH body — features,
 * merge options, description, homepage, and the two security_and_analysis
 * toggles, which GitHub nests inside the same PATCH rather than exposing
 * separately — goes in a single request. Enabling five such settings costs
 * one API call, not five. Everything else has an endpoint of its own.
 *
 * Each group succeeds or fails together: if the one PATCH request for a
 * repository's settings fails, every change bundled into it is reported as
 * failed with the same reason, since none of them actually happened.
 *
 * Order is deliberate where it matters. The default branch is renamed before
 * anything that could name a branch, so a ruleset or a seeded file lands
 * against the name the configuration actually declares. Unarchiving comes
 * before everything, and archiving after everything, because on either side of
 * those the repository accepts no writes at all.
 *
 * Once a rename of the repository succeeds, every later request uses the new
 * name. The results keep the name and ids the changes were planned with.
 */
export async function applyRepoChanges(
  octokit: Octokit,
  owner: string,
  repo: string,
  planned: Change[],
): Promise<AppliedChange[]> {
  return applyResources(
    RESOURCES,
    'repository',
    { repo, write: (run) => ({ octokit, owner, repo: run.repo, renamed: run.renamed }) },
    planned,
  );
}

/**
 * Apply every organisation change that is not blocked.
 *
 * The settings all live on one object and are written through one PATCH, so
 * that group succeeds or fails together — the same rule the repository
 * settings body already follows, and reported the same way, since none of them
 * happened if the request did not.
 *
 * Custom property definitions are the exception, and not by preference: each
 * one has its own endpoint. One request each also means one outcome each.
 *
 * Teams are the first thing at this level that can depend on another thing at
 * this level, so they go through the dependency graph rather than a written
 * order: a child team is attempted after the parent this run is creating, and
 * a child whose parent failed is blocked instead of sent somewhere that does
 * not exist.
 */
export async function applyOrganizationChanges(
  octokit: Octokit,
  owner: string,
  planned: Change[],
): Promise<AppliedChange[]> {
  const changes = planned.filter((change) => change.key.startsWith('organization.'));
  if (changes.length === 0) return [];

  const settings = changes.filter((change) => ORGANIZATION_FIELDS[change.key] !== undefined);
  const definitions = changes.filter((change) => change.key.startsWith('organization.properties.'));
  const rulesets = changes.filter((change) => change.key.startsWith('organization.rulesets.'));
  /**
   * Teams and the people on them are ordered together, because a membership
   * waits for the team it is on the same way a child team waits for its
   * parent. Ordering them apart would put someone on a team that the same run
   * had not created yet.
   */
  const teams = orderByDependency(
    changes.filter(
      (change) =>
        change.key.startsWith('organization.teams.') ||
        change.key.startsWith('organization.membership.') ||
        change.key.startsWith('organization.roles.'),
    ),
  );

  const results: AppliedChange[] = [];
  const failed = new Set<string>();
  const record = (result: AppliedChange): AppliedChange => {
    if (result.outcome !== 'applied') failed.add(result.id);
    results.push(result);
    return result;
  };

  if (settings.length > 0) {
    const body: Record<string, unknown> = {};
    for (const change of settings) body[ORGANIZATION_FIELDS[change.key] as string] = change.to;
    try {
      await octokit.request('PATCH /orgs/{org}', { org: owner, ...body });
      for (const change of settings) record({ ...change, outcome: 'applied' });
    } catch (error) {
      const message = describeError(error);
      for (const change of settings) record({ ...change, outcome: 'failed', error: message });
    }
  }

  for (const change of definitions) {
    const payload = change.payload as
      { property: string; body?: Record<string, unknown>; remove?: boolean } | undefined;
    record(
      await attempt(change, async () => {
        if (!payload) throw new Error('no property definition to write');
        if (payload.remove) {
          await deletePropertySchema(octokit, owner, payload.property);
          return;
        }
        await putPropertySchema(octokit, owner, payload.property, payload.body ?? {});
      }),
    );
  }

  /**
   * Already ordered so a parent comes before its children, and a team before
   * the people on it and the roles it is granted. Anything whose prerequisite
   * failed is recorded as blocked rather than attempted, which is the
   * difference between a run that reports what it did and one that reports an
   * error GitHub raised about a team nobody can see in the plan.
   */
  for (const change of teams) {
    const reason = blockedByPrerequisite(change, failed);
    if (reason !== undefined) {
      record({ ...change, outcome: 'blocked', error: reason });
      continue;
    }

    const payload = change.payload as
      | {
          team?: string;
          body?: Record<string, unknown>;
          remove?: boolean;
          login?: string;
          role?: string | number;
          kind?: 'users' | 'teams';
          name?: string;
        }
      | undefined;
    record(
      await attempt(change, async () => {
        if (!payload) throw new Error('no team to change');

        /**
         * One holder of one organisation role. The endpoint takes the role's
         * id, which the role listing is what turns the declared name into.
         */
        if (payload.kind !== undefined && payload.name !== undefined) {
          const route =
            payload.kind === 'users'
              ? '/orgs/{org}/organization-roles/users/{username}/{role_id}'
              : '/orgs/{org}/organization-roles/teams/{team_slug}/{role_id}';
          const target = {
            org: owner,
            role_id: payload.role,
            ...(payload.kind === 'users'
              ? { username: payload.name }
              : { team_slug: payload.name }),
          };
          const verb: string = `${payload.remove ? 'DELETE' : 'PUT'} ${route}`;
          await octokit.request(verb, target);
          return;
        }

        if (payload.team === undefined) throw new Error('no team to change');

        /**
         * One person on one team. The same endpoint adds, promotes and demotes;
         * for somebody who is not an organisation member yet it sends an email
         * invitation instead, which is why the plan counts a pending
         * invitation as already asked.
         */
        if (payload.login !== undefined) {
          const target = { org: owner, team_slug: payload.team, username: payload.login };
          if (payload.remove) {
            await octokit.request(
              'DELETE /orgs/{org}/teams/{team_slug}/memberships/{username}',
              target,
            );
            return;
          }
          const put: string = 'PUT /orgs/{org}/teams/{team_slug}/memberships/{username}';
          await octokit.request(put, { ...target, role: payload.role });
          return;
        }

        if (payload.remove) {
          await octokit.request('DELETE /orgs/{org}/teams/{team_slug}', {
            org: owner,
            team_slug: payload.team,
          });
          return;
        }
        if (change.operation === 'create') {
          const create: string = 'POST /orgs/{org}/teams';
          await octokit.request(create, { org: owner, ...(payload.body ?? {}) });
          return;
        }
        const update: string = 'PATCH /orgs/{org}/teams/{team_slug}';
        await octokit.request(update, {
          org: owner,
          team_slug: payload.team,
          ...(payload.body ?? {}),
        });
      }),
    );
  }

  /**
   * Rulesets come after the definitions, because one can select repositories
   * by a property the same run is about to define. The other order would send
   * a condition naming a property that does not exist yet.
   */
  for (const change of rulesets) {
    const payload = change.payload as
      | {
          ruleset: OrganizationRulesetPolicy;
          id?: number;
          existing?: ExistingRuleset;
          context?: RuleContext | StoredRuleContext;
        }
      | undefined;
    record(
      await attempt(change, async () => {
        if (!payload) throw new Error('no ruleset to apply');
        const context = restoreContext(payload.ruleset, payload.context);
        const body = rulesetBody(payload.ruleset, payload.existing, context);
        body.conditions = {
          ...(body.conditions as Record<string, unknown>),
          ...repositoryConditions(payload.ruleset.repositories ?? {}),
        };

        /**
         * The routes are held in variables so their typing does not fix the
         * body's shape here: it is assembled by `rulesetBody` from the policy
         * and whatever the stored ruleset had, which is the only place that
         * knows what belongs in it.
         */
        if (payload.id === undefined) {
          const create: string = 'POST /orgs/{org}/rulesets';
          await octokit.request(create, { org: owner, ...body });
          return;
        }
        const update: string = 'PUT /orgs/{org}/rulesets/{ruleset_id}';
        await octokit.request(update, { org: owner, ruleset_id: payload.id, ...body });
      }),
    );
  }

  return results;
}
