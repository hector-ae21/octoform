import type { Octokit, RestEndpointMethodTypes } from '@octokit/rest';
import { UNREADABLE } from '../config/sentinels.js';
import { capability } from './capabilities.js';
import { RateLimitError, errorMessage, errorStatus } from '../transports/errors.js';
import { graphqlRequest, valueOrUnreadable } from '../transports/graphql.js';
import { paginateAll } from '../transports/rest.js';
import { authenticatedLogin } from '../transports/identity.js';
import { readProtection } from '../resources/protection/branch-model.js';
import { readRuleset } from '../resources/rules/rulesets.js';
import { canonicalLevel, readLevel } from '../resources/access/levels.js';
import { isBotLogin, sameName } from '../core/names.js';
import { RESOURCES } from '../resources/index.js';
import { runningAccount } from '../resources/account.js';
import { decodeContent } from '../resources/reads.js';
import { readRepositorySettings } from '../resources/settings/read.js';
import { observeResources } from '../resources/engine.js';
import { readDefinition } from '../resources/property-definitions/model.js';
import { readTeam } from '../resources/teams/model.js';
import { readRole } from '../resources/roles/model.js';
import { identityKey, namesToResolve } from '../resources/rules/identity.js';
import type {
  AlreadyRead,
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
  RunningAccount,
  RepoStructure,
  Resolution,
  Resolvable,
  SettingValue,
  TeamMembers,
  TeamRole,
} from '../types/index.js';

export { authenticatedLogin } from '../transports/identity.js';
export { getOrganizationDetail } from '../resources/organization-settings/read.js';
export {
  propertyOf,
  readListedPropertyValues,
  readPropertyValues,
} from '../resources/properties/read.js';
export { setPropertyValues } from '../resources/properties/values.js';
export {
  putPropertySchema,
  readPropertyDefinitions,
} from '../resources/property-definitions/schema.js';
export { readTeams } from '../resources/teams/read.js';
export type { CapabilityResult, OwnerDiscovery, PlanLimits } from '../types/index.js';

const ownerDiscoveries = new WeakMap<Octokit, Map<string, Promise<OwnerDiscovery>>>();

const discoveredOrganizations = new WeakMap<Octokit, Map<string, Record<string, unknown>>>();

/**
 * The body {@link discoverOwner} was answered for an organization, once. A
 * second call, and a call for an account that was not discovered by this
 * client, gets nothing, so that whoever compares it later asks GitHub again.
 */
export function takeDiscoveredOrganization(
  octokit: Octokit,
  owner: string,
): Record<string, unknown> | undefined {
  const held = discoveredOrganizations.get(octokit);
  const data = held?.get(owner);
  held?.delete(owner);
  return data;
}

/**
 * Resolve what an owner login actually is: an organization or a personal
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
 * does not stop being an organization halfway through a run. Nothing is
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
    const organizations = discoveredOrganizations.get(octokit) ?? new Map();
    discoveredOrganizations.set(octokit, organizations.set(owner, data));
    return { login: owner, kind: 'org', id: data.id };
  } catch (error) {
    if (errorStatus(error) !== 404) throw error;
  }
  const { data } = await octokit.request('GET /users/{username}', { username: owner });
  return { login: owner, kind: 'user', id: Number(data.id) };
}

/**
 * List repositories owned by an organization or personal account.
 *
 * Private repositories of a personal account are listed only for that account's
 * own token, or for the token of an app installation, which lists the
 * repositories the installation covers.
 *
 * @throws When GitHub refuses the listing, so that it is never read as empty.
 */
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
    if (me && isBotLogin(me)) {
      raw = await listInstallationRepos(octokit, owner);
    } else {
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

/** The repositories of one owner that the token's app installation covers. */
async function listInstallationRepos(octokit: Octokit, owner: string) {
  const covered = (await paginateAll(
    octokit,
    'GET /installation/repositories',
    {},
  )) as RestEndpointMethodTypes['apps']['listReposAccessibleToInstallation']['response']['data']['repositories'];
  return covered.filter((repo) => sameName(repo.owner.login, owner));
}

/**
 * Everything `plan` compares against, flattened into the same dotted keys the
 * configuration uses. Gathered per repository, because most of it is not in
 * the account-wide listing and some of it has an endpoint of its own.
 *
 * Owner-agnostic: `GET /repos/{owner}/{repo}` and everything else called here
 * answer the same way whether `owner` is an organization or a person.
 */
export async function getRepoDetail(
  octokit: Octokit,
  owner: string,
  base: RepoState,
  policy?: PolicySet,
): Promise<RepoDetail> {
  const account = runningAccount(octokit, () => authenticatedLogin(octokit));
  return readRepoDetail(octokit, owner, base, policy, account);
}

/** {@link getRepoDetail} for a run that already knows who it is authenticated as. */
export async function readRepoDetail(
  octokit: Octokit,
  owner: string,
  base: RepoState,
  policy: PolicySet | undefined,
  account: RunningAccount,
  known?: AlreadyRead,
): Promise<RepoDetail> {
  const read = await readRepositorySettings(octokit, owner, base, policy);
  const { has_pages: hasPages } = read;
  const target = hasPages === undefined ? base : { ...base, has_pages: hasPages };
  const structure = policy
    ? await getRepoStructure(octokit, owner, target, policy, account, known)
    : undefined;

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
  account: RunningAccount,
  known: AlreadyRead | undefined,
): Promise<RepoStructure | undefined> {
  return observeResources(RESOURCES, 'repository', policy, {
    octokit,
    owner,
    repo: base,
    account,
    ...(known === undefined ? {} : { known }),
  });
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
 * Read the organization's people: who owns it, who belongs to it, who works on
 * its repositories from outside it, and who has been asked to join.
 *
 * The two-factor listing is asked for separately and allowed to be refused on
 * its own. GitHub answers it only for an organization owner, and a token that
 * governs repositories perfectly well may not be one — losing the rest of the
 * report over a question it was never going to be allowed to ask would be the
 * wrong trade.
 *
 * @throws When any listing fails, other than the refusal of the two-factor one
 *   to a token that is not an owner's, which leaves `withoutTwoFactor` out.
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
  } catch (error) {
    if (!isOwnerOnlyRefusal(error)) throw error;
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

/** Whether GitHub refused the two-factor listing because the token is not an owner's. */
function isOwnerOnlyRefusal(error: unknown): boolean {
  const status = errorStatus(error);
  if (status === 403) return !/rate limit/i.test(errorMessage(error));
  return status === 422 && /only owners can use this filter/i.test((error as Error).message);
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
 * an organization admin (or to a personal account looking at itself), and the
 * mapping from plan name to feature is not something to hard-code and then be
 * wrong about. For a personal account, organization-only features are simply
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
