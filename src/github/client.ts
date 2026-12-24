import type { Octokit } from '@octokit/rest';
import { UNREADABLE } from '../config/sentinels.js';
import { capability } from './capabilities.js';
import {
  RateLimitError,
  errorMessage,
  errorStatus,
  isUserlessTokenRefusal,
} from '../transports/errors.js';
import { graphqlRequest, valueOrUnreadable } from '../transports/graphql.js';
import { paginateAll } from '../transports/rest.js';
import { readProtection } from '../core/branch-protection.js';
import { readRuleset } from '../core/rulesets.js';
import { canonicalLevel, readLevel } from '../core/access.js';
import { sameName } from '../core/names.js';
import { RESOURCES } from '../resources/index.js';
import { resolveIdentities } from '../resources/protection/read.js';
import { decodeContent } from '../resources/reads.js';
import { readRepositorySettings } from '../resources/settings/read.js';
import { observeResources } from '../resources/engine.js';
import { readDefinition } from '../core/properties.js';
import { readTeam } from '../core/teams.js';
import { readRole } from '../core/roles.js';
import { identityKey, namesToResolve } from '../core/identity.js';
import { ORGANIZATION_FIELDS } from '../core/organization.js';
import type {
  BranchProtectionSettings,
  ExistingBranchProtection,
  CapabilityResult,
  EnvironmentProtection,
  ExistingEnvironment,
  ExistingInvitation,
  ExistingProperty,
  ExistingRole,
  ExistingRuleset,
  ExistingTeam,
  OrganizationPeople,
  OwnerDiscovery,
  OwnerKind,
  PlanLimits,
  PolicySet,
  RepoDetail,
  RepoState,
  RepoStructure,
  Resolution,
  Resolvable,
  SettingValue,
  TeamMembers,
  TeamRole,
} from '../types/index.js';

export { setPropertyValues } from '../resources/properties/values.js';
export type { CapabilityResult, OwnerDiscovery, PlanLimits } from '../types/index.js';

const ownerDiscoveries = new WeakMap<Octokit, Map<string, Promise<OwnerDiscovery>>>();

/**
 * Resolve what an owner login actually is: an organisation or a personal
 * account, and GitHub's numeric identity for it.
 *
 * Kind is asked of the API rather than declared in configuration, because an
 * org and a user can share a login and configuration is the wrong place to
 * get that wrong. The numeric id is the identity that survives a rename;
 * addressing an owner by it elsewhere is how two logins that briefly collide
 * during a rename cannot be confused with each other.
 *
 * The answer is remembered for the life of the client, keyed by login. A run
 * that governs several owners asks about each of them from more than one
 * place — `detectOwnerKind` below shares this same cache — and an account
 * does not stop being an organisation halfway through a run. Nothing is
 * written outside the process, and a fresh client asks again.
 */
export async function discoverOwner(octokit: Octokit, owner: string): Promise<OwnerDiscovery> {
  const known = ownerDiscoveries.get(octokit) ?? new Map<string, Promise<OwnerDiscovery>>();
  ownerDiscoveries.set(octokit, known);
  const cached = known.get(owner);
  if (cached) return cached;

  const pending = requestOwnerDiscovery(octokit, owner);
  known.set(owner, pending);
  try {
    return await pending;
  } catch (error) {
    known.delete(owner);
    throw error;
  }
}

/** The owner kind alone, for callers that have no use for the numeric identity. */
export async function detectOwnerKind(octokit: Octokit, owner: string): Promise<OwnerKind> {
  return (await discoverOwner(octokit, owner)).kind;
}

async function requestOwnerDiscovery(octokit: Octokit, owner: string): Promise<OwnerDiscovery> {
  try {
    const { data } = await octokit.request('GET /orgs/{org}', { org: owner });
    return { login: owner, kind: 'org', id: data.id };
  } catch (error) {
    if (errorStatus(error) !== 404) throw error;
  }
  const { data } = await octokit.request('GET /users/{username}', { username: owner });
  return { login: owner, kind: 'user', id: Number(data.id) };
}

/**
 * The authenticated token's own login, or undefined for a token type that
 * does not expose one. Used to tell "manage my own account" (which can see
 * private repositories, via /user/repos) apart from "look at someone else's
 * public profile" (which never can, no matter whose token is used).
 */
export async function authenticatedLogin(octokit: Octokit): Promise<string | undefined> {
  try {
    const { data } = await octokit.users.getAuthenticated();
    return data.login;
  } catch (error) {
    if (isUserlessTokenRefusal(error)) return undefined;
    throw error;
  }
}

/** List repositories owned by an organization or personal account. */
export async function listRepos(
  octokit: Octokit,
  owner: string,
  kind: OwnerKind,
): Promise<RepoState[]> {
  let raw: Array<{
    name: string;
    visibility?: string;
    private?: boolean;
    archived?: boolean;
    default_branch?: string;
    description?: string | null;
    homepage?: string | null;
    topics?: string[];
  }>;

  if (kind === 'org') {
    raw = await octokit.paginate(octokit.repos.listForOrg, {
      org: owner,
      per_page: 100,
      type: 'all',
    });
  } else {
    const me = await authenticatedLogin(octokit);
    raw =
      me && sameName(me, owner)
        ? await octokit.paginate(octokit.repos.listForAuthenticatedUser, {
            per_page: 100,
            affiliation: 'owner',
          })
        : await octokit.paginate(octokit.repos.listForUser, {
            username: owner,
            per_page: 100,
            type: 'owner',
          });
  }

  return raw.map((r) => ({
    name: r.name,
    visibility: (r.visibility ?? (r.private ? 'private' : 'public')) as RepoState['visibility'],
    archived: r.archived ?? false,
    default_branch: r.default_branch ?? '',
    description: r.description ?? null,
    homepage: r.homepage ?? null,
    topics: r.topics ?? [],
  }));
}

/**
 * Everything `plan` compares against, flattened into the same dotted keys the
 * configuration uses. Gathered per repository, because most of it is not in
 * the account-wide listing and some of it has an endpoint of its own.
 *
 * Owner-agnostic: `GET /repos/{owner}/{repo}` and everything else called here
 * answer the same way whether `owner` is an organisation or a person.
 */
export async function getRepoDetail(
  octokit: Octokit,
  owner: string,
  base: RepoState,
  policy?: PolicySet,
): Promise<RepoDetail> {
  const read = await readRepositorySettings(octokit, owner, base, policy);
  const structure = policy ? await getRepoStructure(octokit, owner, base, policy) : undefined;

  return { ...base, ...read, ...(structure ? { structure } : {}) };
}

/**
 * Whether the current owner plan and token can manage rulesets on one private
 * repository.
 *
 * GitHub exposes no direct "can manage private rulesets" capability. Branch
 * protection has the same plan availability as repository rulesets, however,
 * and its read-only endpoint distinguishes an unprotected branch from a plan
 * or permission failure: 404 "Branch not protected" means the feature is
 * available but unused, while 403 means this owner/token combination cannot
 * manage it. A generic 404 is deliberately not treated as proof of either,
 * since GitHub also uses opaque 404s when a token cannot see a resource at
 * all — that case is reported `unknown`, not guessed at.
 */
export async function detectRulesetCapability(
  octokit: Octokit,
  owner: string,
  repo: string,
  defaultBranch: string,
): Promise<CapabilityResult> {
  if (!defaultBranch) {
    return capability('unknown', 'the repository has no default branch to probe', 'resource-state');
  }

  try {
    await octokit.request('GET /repos/{owner}/{repo}/branches/{branch}/protection', {
      owner,
      repo,
      branch: defaultBranch,
    });
    return capability('supported', 'branch protection is readable for this repository', 'endpoint');
  } catch (error) {
    if (error instanceof RateLimitError) {
      return capability(
        'unknown',
        `branch protection could not be read: ${error.message}`,
        'endpoint',
      );
    }
    const status = errorStatus(error);
    const message = errorMessage(error);

    if (status === 404 && /^branch not protected$/i.test(message.trim())) {
      return capability(
        'supported',
        'the endpoint answered; this branch simply has no protection configured yet',
        'endpoint',
      );
    }
    if (status === 404) {
      return capability(
        'unknown',
        'GitHub returned an unexplained 404 for branch protection',
        'endpoint',
      );
    }
    if (status === 403) {
      return capability(
        'forbidden',
        'the current owner plan and token cannot manage rulesets on private repositories',
        'permission',
      );
    }
    throw error;
  }
}

/**
 * Gather only what this repository's policy actually asks about.
 *
 * Each of these costs at least one request, several cost one per declared
 * item, and most repositories declare none of them — so nothing here is
 * fetched speculatively. Every field is left `undefined` when it could not be
 * read, which `plan` reports as blocked rather than treating as "absent".
 */
async function getRepoStructure(
  octokit: Octokit,
  owner: string,
  base: RepoState,
  policy: PolicySet,
): Promise<RepoStructure | undefined> {
  return observeResources(RESOURCES, 'repository', policy, { octokit, owner, repo: base });
}

/**
 * Read one custom property for every repository in the organisation.
 *
 * Custom properties are an organisation-only feature: callers should not
 * invoke this for a personal account at all, since there is nothing to read
 * there, not even an empty result. `undefined` means the values could not be
 * read, because the token or the organisation's plan does not allow it, which
 * is not the same as no repository having one.
 */
export async function readPropertyValues(
  octokit: Octokit,
  org: string,
  property: string,
): Promise<Map<string, string> | undefined> {
  const values = new Map<string, string>();
  try {
    const pages = await octokit.paginate('GET /orgs/{org}/properties/values', {
      org,
      per_page: 100,
    });
    for (const entry of pages as Array<{
      repository_name: string;
      properties: Array<{ property_name: string; value: string | null }>;
    }>) {
      const match = entry.properties?.find((p) => p.property_name === property);
      if (match?.value) values.set(entry.repository_name, match.value);
    }
  } catch (error) {
    const status = errorStatus(error);
    if (status === 403 || status === 404) return undefined;
    throw error;
  }
  return values;
}

/**
 * A file's contents, or null when the repository does not have it.
 *
 * Only used for classification, where "no such file" is the answer half the
 * rules are looking for rather than a failure.
 *
 * @throws Error when the file could not be read: any failure other than a 404,
 *   a directory, or an answer without content.
 */
export async function readRepoFile(
  octokit: Octokit,
  owner: string,
  repo: string,
  path: string,
): Promise<string | null> {
  try {
    const { data } = await octokit.request('GET /repos/{owner}/{repo}/contents/{path}', {
      owner,
      repo,
      path,
    });
    return decodeContent(data);
  } catch (error) {
    if (errorStatus(error) === 404) return null;
    throw new Error(`could not read ${path}: ${(error as Error).message}`, { cause: error });
  }
}

/**
 * Every custom property the organisation defines, by name.
 *
 * Returns nothing rather than an empty map when the listing fails: an empty
 * map would say "this property does not exist yet" about properties that do,
 * and creating one over the other is how a definition loses the fields nobody
 * declared.
 */
export async function readPropertyDefinitions(
  octokit: Octokit,
  org: string,
): Promise<Record<string, ExistingProperty> | undefined> {
  try {
    const pages = await octokit.paginate('GET /orgs/{org}/properties/schema', {
      org,
      per_page: 100,
    });
    const definitions: Record<string, ExistingProperty> = {};
    for (const raw of pages as Array<Record<string, unknown>>) {
      const definition = readDefinition(raw);
      if (definition) definitions[definition.name] = definition;
    }
    return definitions;
  } catch {
    return undefined;
  }
}

/**
 * Rulesets the organisation aims at its repositories.
 *
 * Same shape as the repository listing and the same extra request per ruleset,
 * for the same reason: the list endpoint returns summaries with no rules and
 * no conditions in them, and the conditions are the half that says which
 * repositories are affected.
 */
export async function readOrganizationRulesets(
  octokit: Octokit,
  org: string,
): Promise<ExistingRuleset[] | undefined> {
  try {
    const summaries = (await octokit.paginate('GET /orgs/{org}/rulesets', {
      org,
      per_page: 100,
    })) as Array<{ id: number; name: string }>;

    return await Promise.all(
      summaries.map(async (summary) => {
        const { data } = await octokit.request('GET /orgs/{org}/rulesets/{ruleset_id}', {
          org,
          ruleset_id: summary.id,
        });
        return readRuleset(data as Parameters<typeof readRuleset>[0]);
      }),
    );
  } catch {
    return undefined;
  }
}

/**
 * Every team the token can see, by slug.
 *
 * GitHub's listing is what is "visible to the authenticated user", so a secret
 * team a token cannot see is simply not here. That is why this returns nothing
 * on failure rather than an empty map: the two answers lead to opposite
 * behaviour, and reading a failure as "the organisation has no teams" would
 * plan to create every one of them.
 */
export async function readTeams(
  octokit: Octokit,
  org: string,
): Promise<Record<string, ExistingTeam> | undefined> {
  try {
    const pages = await octokit.paginate('GET /orgs/{org}/teams', { org, per_page: 100 });
    const teams: Record<string, ExistingTeam> = {};
    for (const raw of pages as Array<Parameters<typeof readTeam>[0]>) {
      const team = readTeam(raw);
      if (team) teams[team.slug] = team;
    }
    return teams;
  } catch {
    return undefined;
  }
}

/**
 * Who is on a team, with the people who have answered kept apart from the
 * people who have only been asked.
 *
 * Three requests, and a fourth per pending person. The two role listings
 * partition the active members, so their roles come for free rather than
 * costing a request each. The pending ones cannot: GitHub says the `role` on a
 * team invitation "refers to the Organization Invitation role", not the team
 * one, so the team role is asked for per pending person instead of guessed —
 * which in the steady state is nobody.
 */
export async function readTeamMembers(
  octokit: Octokit,
  org: string,
  slug: string,
): Promise<TeamMembers | undefined> {
  try {
    const active: Record<string, TeamRole> = {};
    for (const role of ['member', 'maintainer'] as const) {
      const pages = await octokit.paginate('GET /orgs/{org}/teams/{team_slug}/members', {
        org,
        team_slug: slug,
        role,
        per_page: 100,
      });
      for (const entry of pages as Array<{ login?: string }>) {
        if (entry.login) active[entry.login] = role;
      }
    }

    const invited = (await octokit.paginate('GET /orgs/{org}/teams/{team_slug}/invitations', {
      org,
      team_slug: slug,
      per_page: 100,
    })) as Array<{ login?: string | null }>;

    const pending: Record<string, TeamRole> = {};
    for (const entry of invited) {
      /** An invitation sent to an email address has no login to match against. */
      if (!entry.login) continue;
      const { data } = await octokit.request(
        'GET /orgs/{org}/teams/{team_slug}/memberships/{username}',
        { org, team_slug: slug, username: entry.login },
      );
      const membership = data as { role?: string; state?: string };
      if (membership.state !== 'pending') continue;
      pending[entry.login] = membership.role === 'maintainer' ? 'maintainer' : 'member';
    }

    return { active, pending };
  } catch {
    return undefined;
  }
}

/**
 * The organisation's roles, by name, and who holds each of the named ones.
 *
 * The listing is what turns a name in a configuration file into the id the
 * assignment endpoints take. Holders are only read for the roles a policy
 * actually names, at two requests each.
 *
 * @param wanted - Role names the policy declares; others are listed but not
 *   asked about, since nothing is going to be compared against them.
 */
export async function readOrganizationRoles(
  octokit: Octokit,
  org: string,
  wanted: readonly string[],
): Promise<Record<string, ExistingRole> | undefined> {
  let roles: Record<string, ExistingRole>;
  try {
    const { data } = await octokit.request('GET /orgs/{org}/organization-roles', { org });
    const listed = (data as { roles?: Array<Parameters<typeof readRole>[0]> }).roles;
    if (!Array.isArray(listed)) return undefined;
    roles = {};
    for (const raw of listed) {
      const role = readRole(raw);
      if (role) roles[role.name] = role;
    }
  } catch {
    return undefined;
  }

  for (const name of wanted) {
    const role = roles[name];
    if (role === undefined) continue;
    try {
      const users = (await octokit.paginate('GET /orgs/{org}/organization-roles/{role_id}/users', {
        org,
        role_id: role.id,
        per_page: 100,
      })) as Array<{ login?: string }>;
      const teams = (await octokit.paginate('GET /orgs/{org}/organization-roles/{role_id}/teams', {
        org,
        role_id: role.id,
        per_page: 100,
      })) as Array<{ slug?: string }>;
      role.users = users.map((entry) => entry.login).filter((login): login is string => !!login);
      role.teams = teams.map((entry) => entry.slug).filter((slug): slug is string => !!slug);
    } catch {
      /** Left absent rather than empty, so nobody is granted a role they hold. */
    }
  }

  return roles;
}

/**
 * Read the organisation's people: who owns it, who belongs to it, who works on
 * its repositories from outside it, and who has been asked to join.
 *
 * The two-factor listing is asked for separately and allowed to fail on its
 * own. GitHub answers it only for an organisation owner, and a token that
 * governs repositories perfectly well may not be one — losing the rest of the
 * report over a question it was never going to be allowed to ask would be the
 * wrong trade.
 */
export async function readOrganizationPeople(
  octokit: Octokit,
  org: string,
): Promise<OrganizationPeople> {
  const logins = async (role: 'admin' | 'member'): Promise<string[]> => {
    const pages = (await octokit.paginate('GET /orgs/{org}/members', {
      org,
      role,
      per_page: 100,
    })) as Array<{ login?: string }>;
    return pages.map((entry) => entry.login).filter((login): login is string => !!login);
  };

  const outside = (await octokit.paginate('GET /orgs/{org}/outside_collaborators', {
    org,
    per_page: 100,
  })) as Array<{ login?: string }>;

  const pending = (await octokit.paginate('GET /orgs/{org}/invitations', {
    org,
    per_page: 100,
  })) as OrganizationPeople['pending'];

  const failed = (await octokit.paginate('GET /orgs/{org}/failed_invitations', {
    org,
    per_page: 100,
  })) as OrganizationPeople['failed'];

  let withoutTwoFactor: string[] | undefined;
  try {
    const pages = (await octokit.paginate('GET /orgs/{org}/members', {
      org,
      filter: '2fa_disabled',
      per_page: 100,
    })) as Array<{ login?: string }>;
    withoutTwoFactor = pages
      .map((entry) => entry.login)
      .filter((login): login is string => !!login);
  } catch {
    withoutTwoFactor = undefined;
  }

  return {
    admins: await logins('admin'),
    members: await logins('member'),
    outsideCollaborators: outside
      .map((entry) => entry.login)
      .filter((login): login is string => !!login),
    ...(withoutTwoFactor === undefined ? {} : { withoutTwoFactor }),
    pending,
    failed,
  };
}

/**
 * Look up the names an organisation ruleset has to send as numbers.
 *
 * The same lookup the repository read already does, exposed because an
 * organisation ruleset belongs to no repository and so has nowhere else to
 * borrow one from.
 */
export async function resolveOwnerNames(
  octokit: Octokit,
  owner: string,
  names: readonly Resolvable[],
): Promise<Resolution> {
  return resolveIdentities(octokit, owner, names);
}

/**
 * Create or replace one custom property definition.
 *
 * The body is built by the caller from the definition that already stands.
 * GitHub does not document what an omitted field becomes, so everything is
 * sent back.
 */
export async function putPropertySchema(
  octokit: Octokit,
  org: string,
  property: string,
  body: Record<string, unknown>,
): Promise<void> {
  /**
   * The route is held in a variable so its typing does not fix the body's
   * shape here. It is built by the caller from the definition that stands, and
   * the bundled types for this endpoint predate `url` as a value type.
   */
  const route: string = 'PUT /orgs/{org}/properties/schema/{custom_property_name}';
  await octokit.request(route, { org, custom_property_name: property, ...body });
}

/** Remove a definition, and with it the value every repository had for it. */
export async function deletePropertySchema(
  octokit: Octokit,
  org: string,
  property: string,
): Promise<void> {
  await octokit.request('DELETE /orgs/{org}/properties/schema/{custom_property_name}', {
    org,
    custom_property_name: property,
  });
}

const planLimits = new WeakMap<Octokit, Map<string, Promise<PlanLimits>>>();

/**
 * Remembered for the life of the client, keyed by owner.
 *
 * `audit` and a future `inspect capabilities` command both ask about the same
 * owner, and the probes behind this call cost a request each — there is no
 * reason a second question in the same run should pay for them again.
 */
export async function detectLimits(
  octokit: Octokit,
  owner: string,
  kind: OwnerKind,
): Promise<PlanLimits> {
  const known = planLimits.get(octokit) ?? new Map<string, Promise<PlanLimits>>();
  planLimits.set(octokit, known);
  const cached = known.get(owner);
  if (cached) return cached;

  const pending = requestLimits(octokit, owner, kind);
  known.set(owner, pending);
  try {
    return await pending;
  } catch (error) {
    known.delete(owner);
    throw error;
  }
}

/**
 * What the account actually allows.
 *
 * Probed rather than inferred from a plan name: the plan is only visible to
 * an organisation admin (or to a personal account looking at itself), and the
 * mapping from plan name to feature is not something to hard-code and then be
 * wrong about. For a personal account, organisation-only features are simply
 * absent — there is nothing to probe, and saying so is not a plan limitation.
 */
async function requestLimits(
  octokit: Octokit,
  owner: string,
  kind: OwnerKind,
): Promise<PlanLimits> {
  if (kind === 'user') {
    /** The plan is only reported, so an account that cannot be read is left without one. */
    let plan: string | undefined;
    try {
      const { data } = await octokit.users.getAuthenticated();
      if (sameName(data.login, owner)) plan = (data as { plan?: { name?: string } }).plan?.name;
    } catch {}
    return { ownerKind: 'user', plan, orgRulesets: false };
  }

  let plan: string | undefined;
  try {
    const res = await octokit.orgs.get({ org: owner });
    plan = (res.data as { plan?: { name?: string } }).plan?.name;
  } catch {}

  let orgRulesets: boolean | null = true;
  try {
    await octokit.request('GET /orgs/{org}/rulesets', { org: owner, per_page: 1 });
  } catch (error) {
    const refused = errorStatus(error) === 403 && !/rate limit/i.test(errorMessage(error));
    orgRulesets = refused ? false : null;
  }

  return { ownerKind: 'org', plan, orgRulesets };
}

/**
 * The organisation's own settings, keyed the way a change names them.
 *
 * One request answers all of them: unlike a repository, an organisation keeps
 * everything octoform manages here on the object itself. A field GitHub did
 * not return at all reads as `UNREADABLE` rather than as unset, so a policy
 * cannot be planned over an answer that never came.
 */
export async function getOrganizationDetail(
  octokit: Octokit,
  owner: string,
): Promise<Record<string, SettingValue> | undefined> {
  let data: Record<string, unknown>;
  try {
    const response = await octokit.request('GET /orgs/{org}', { org: owner });
    data = response.data as unknown as Record<string, unknown>;
  } catch {
    return undefined;
  }

  const settings: Record<string, SettingValue> = {};
  for (const [key, field] of Object.entries(ORGANIZATION_FIELDS)) {
    const value = data[field];
    if (value === undefined) {
      settings[key] = UNREADABLE;
    } else if (typeof value === 'boolean' || typeof value === 'string' || value === null) {
      settings[key] = value;
    } else {
      settings[key] = UNREADABLE;
    }
  }
  return settings;
}
