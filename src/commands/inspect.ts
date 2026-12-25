export {
  reportInspectedApps,
  reportInspectedCapabilities,
  reportInspectedConfig,
  reportInspectedMembers,
} from '../report/inspect.js';
import type { Octokit } from '@octokit/rest';
import {
  detectLimits,
  detectRulesetCapability,
  discoverOwner,
  readOrganizationPeople,
} from '../github/client.js';
import { EXIT_AUTH_ERROR } from '../cli-exit-codes.js';
import { errorExitStatus } from '../exit-status.js';
import { errorStatus } from '../transports/errors.js';
import { stoppedRequests, withinEveryLimit } from '../transports/resilience.js';
import { paginateAll } from '../transports/rest.js';
import { capability } from '../github/capabilities.js';
import { describeNotApplicable, notApplicable } from '../config/applicability.js';
import { notInTheOrganization, peopleNamedBy, readInvitation } from '../core/members.js';
import type {
  InspectedApps,
  InspectedCapabilities,
  InspectedMembers,
  InspectedOwner,
  InspectedRepository,
  InstalledApp,
  OwnerScope,
} from '../types/index.js';

/**
 * The fully resolved policy for one owner, with nothing left to imports,
 * types, or policy references to explain: this is what `plan` would actually
 * compare a repository against.
 *
 * Read-only and offline — it never contacts GitHub, the same as
 * `config validate`. What it cannot yet show is which layer contributed each
 * value; today it shows only the final, resolved shape.
 */
export function inspectConfig(scopes: OwnerScope[]): InspectedOwner[] {
  return scopes.map((scope) => ({ owner: scope.owner, resolved: scope }));
}

/**
 * What octoform determined this owner supports, and the evidence behind it —
 * the same discovery and applicability checks every command already runs,
 * surfaced directly instead of inferred from a plan's side effects.
 *
 * @throws When the token stopped being accepted or a rate limit refused a
 *   request before the report was complete, since what was not read would
 *   otherwise pass for unknown.
 */
export async function inspectCapabilities(
  octokit: Octokit,
  scope: OwnerScope,
  repo?: string,
): Promise<InspectedCapabilities> {
  return await withinEveryLimit(() => readCapabilities(octokit, scope, repo));
}

async function readCapabilities(
  octokit: Octokit,
  scope: OwnerScope,
  repo: string | undefined,
): Promise<InspectedCapabilities> {
  const discovery = await discoverOwner(octokit, scope.owner);
  const limits = await detectLimits(octokit, scope.owner, discovery.kind);
  const findings = notApplicable(scope, discovery.kind).map((finding) => ({
    path: finding.path,
    reason: describeNotApplicable(finding, discovery.kind),
  }));

  const repository =
    repo === undefined ? undefined : await inspectRepository(octokit, scope.owner, repo);
  const stopped = stoppedRequests(octokit);
  if (stopped) throw stopped;

  return {
    discovery,
    plan: limits.plan,
    organizationRulesets: limits.orgRulesets,
    notApplicable: findings,
    ...(repository === undefined ? {} : { repository }),
  };
}

/**
 * What one repository supports, which is not always what its owner supports.
 *
 * Rulesets are the reason this is asked per repository rather than per owner:
 * on a private repository they depend on the account's plan and on the token,
 * and octoform refuses to assume either. On a public repository they are
 * always available, so nothing is probed and the answer says so — a probe
 * whose result is known in advance is a request spent proving nothing.
 */
async function inspectRepository(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<InspectedRepository> {
  const { data } = await octokit.request('GET /repos/{owner}/{repo}', { owner, repo });
  const { visibility, default_branch: defaultBranch } = data as {
    visibility?: string;
    default_branch?: string;
  };

  const rulesets =
    visibility === 'private'
      ? await detectRulesetCapability(octokit, owner, repo, defaultBranch ?? '')
      : capability(
          'supported',
          'rulesets are always available on a repository that is not private',
          'resource-state',
        );

  return { name: repo, visibility: visibility ?? 'unknown', rulesets };
}

/**
 * Who is in the organization, and which of the people the configuration names
 * are not.
 *
 * Read-only and organization-only. A personal account has no members, no
 * outside collaborators and no invitations, so there is nothing here to report
 * rather than an empty version of it.
 *
 * @param scope - The resolved configuration, read for the people it names.
 * @param now - The moment invitation ages are measured against.
 */
export async function inspectMembers(
  octokit: Octokit,
  scope: OwnerScope,
  now: Date = new Date(),
): Promise<InspectedMembers> {
  const people = await readOrganizationPeople(octokit, scope.owner);
  const pendingInvitations = people.pending.map((raw) => readInvitation(raw, now));

  /**
   * Everyone the organization knows in any capacity. Being an outside
   * collaborator counts, and so does having been invited: neither is a person
   * the configuration is about to introduce.
   */
  const known = new Set([
    ...people.admins,
    ...people.members,
    ...people.outsideCollaborators,
    ...pendingInvitations.map((invitation) => invitation.login).filter((login) => login !== null),
  ]);

  return {
    owner: scope.owner,
    admins: [...people.admins].sort(),
    members: [...people.members].sort(),
    outsideCollaborators: [...people.outsideCollaborators].sort(),
    ...(people.withoutTwoFactor === undefined
      ? {}
      : { withoutTwoFactor: [...people.withoutTwoFactor].sort() }),
    pendingInvitations,
    failedInvitations: people.failed.map((raw) => readInvitation(raw, now)),
    notInTheOrganization: notInTheOrganization(peopleNamedBy(scope), known),
  };
}

/** An installation as GitHub lists it. */
interface Installation {
  id: number;
  app_slug: string;
  repository_selection: InstalledApp['repositorySelection'];
  permissions: Record<string, string>;
  events: string[];
  suspended_at?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * The GitHub Apps installed in an organization. Read-only.
 *
 * @throws With the status GitHub answered; a refusal names the scope or
 *   permission the listing needs.
 */
export async function inspectApps(octokit: Octokit, scope: OwnerScope): Promise<InspectedApps> {
  let listed: Installation[];
  try {
    listed = (await paginateAll(octokit, 'GET /orgs/{org}/installations', {
      org: scope.owner,
    })) as Installation[];
  } catch (error) {
    const status = errorStatus(error);
    const refused =
      status === 404 || (status === 403 && errorExitStatus(error) === EXIT_AUTH_ERROR);
    if (!refused) throw error;
    const message = `${(error as Error).message}. Listing the apps of an organization takes an owner of it, with the admin:org scope on a classic token or organization_administration: read on a fine-grained one.`;
    throw Object.assign(new Error(message, { cause: error }), { status });
  }
  return {
    owner: scope.owner,
    apps: listed.map((installation) => ({
      slug: installation.app_slug,
      id: installation.id,
      repositorySelection: installation.repository_selection,
      permissions: Object.entries(installation.permissions)
        .map(([name, level]) => `${name}:${level}`)
        .sort(),
      events: [...installation.events].sort(),
      suspended: Boolean(installation.suspended_at),
      ...(installation.suspended_at ? { suspendedAt: installation.suspended_at } : {}),
      createdAt: installation.created_at,
      updatedAt: installation.updated_at,
    })),
  };
}
