/**
 * An in-memory GitHub for running the compiled CLI end to end.
 *
 * Loaded with `node --import`, it replaces `globalThis.fetch`. The state is
 * read from the JSON file named by `FAKE_GITHUB_STATE`, and written back with
 * the requests received, as each one arrives and when the process exits. A route
 * it does not know ends the process with {@link UNEXPECTED_ROUTE}, so that no
 * behaviour can rest on an answer nobody wrote.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { KEY_ID, PUBLIC_KEY } from './secret-public-key.js';

/** Exit status of a process that asked for something this fake does not serve. */
export const UNEXPECTED_ROUTE = 99;

/** One request the fake received. */
export interface FakeRequest {
  method: string;
  path: string;
  /** The query string, when the request had one. */
  query?: string;
  body?: unknown;
}

export interface FakeTeam {
  id: number;
  name: string;
  description?: string;
  privacy?: string;
  notification_setting?: string;
  /** Slug of the parent team. */
  parent?: string;
  members: Record<string, string>;
}

export interface FakeCopilotCodeReview {
  review_effort: { configured: string | null; effective: string };
  available_review_efforts: string[];
  severity_filter: string;
  custom_instructions_enabled: boolean;
  mcp_enabled: boolean;
  cross_repo_context_enabled: boolean;
}

export interface FakeCopilotEffort {
  default_review_effort: {
    configured: string | null;
    effective: string;
    editable: boolean;
    managed_by: string;
  };
  available_review_efforts: string[];
}

export interface FakeCopilotRunner {
  runner_type: string;
  runner_labels: string[];
  runner_group_name: string | null;
  allow_repository_customization: boolean;
  configured_by: string;
}

export interface FakePullRequestCap {
  enabled: boolean;
  max_open_pull_requests: number;
  include_drafts: boolean;
}

export interface FakeRepository {
  settings: Record<string, unknown>;
  properties: Record<string, unknown>;
  rulesets: Array<Record<string, unknown>>;
  /** Actions policies, as GitHub stores them. */
  actionsPolicies?: Array<Record<string, unknown>>;
  environments?: Array<Record<string, unknown>>;
  /** Actions secrets. An environment keeps its own under the same member. */
  secrets?: FakeSecret[];
  dependabotSecrets?: FakeSecret[];
  codespacesSecrets?: FakeSecret[];
  copilotCodeReview?: FakeCopilotCodeReview;
  pullRequestCap?: FakePullRequestCap;
  pullRequestCapBypass?: string[];
  hooks?: FakeHook[];
  /** The Pages site, when there is one. */
  pages?: FakeSite;
  /** The repository says it has a site, and reading it answers 404. */
  pagesHidden?: boolean;
  autolinks?: FakeEntry[];
  deployKeys?: FakeEntry[];
  /** Text that makes a new autolink or deploy key refused. */
  refusedEntries?: string[];
  /** Text of a new autolink or deploy key that is stored and answered with a gateway error. */
  unansweredEntries?: string[];
  /** Text files by path. */
  files?: Record<string, string>;
  /** Branches besides the default one. */
  branches?: string[];
  /** Branches GitHub refuses to create. */
  refusedBranches?: string[];
  /** Classic protection by branch, in the shape GitHub answers with. */
  protection?: Record<string, Record<string, unknown>>;
  /** Direct collaborators and the role each holds. */
  collaborators?: Record<string, string>;
  invitations?: Array<{ id: number; login: string; permissions: string; expired?: boolean }>;
  /** Teams with access, by slug, and the role of each. */
  teams?: Record<string, string>;
  labels?: Array<Record<string, unknown>>;
  milestones?: Array<Record<string, unknown>>;
  /** Security features that are on, by endpoint name. */
  toggles?: Record<string, boolean>;
  codeScanning?: boolean;
  /** The first analysis of the default setup has not ended. */
  firstAnalysisPending?: boolean;
  /** Fields of `security_and_analysis` the plan does not include. */
  unofferedAnalysis?: string[];
  /** The answer to an update carries no `security_and_analysis`. */
  unansweredAnalysis?: boolean;
  /** An organization setting turns deploy keys off. */
  deployKeysDisabled?: boolean;
  /** The Dependabot runner, standard when left out. */
  dependabotRunner?: { runner_type: string; runner_labels: string[]; runner_group: string | null };
  /** The answer to a write of the Dependabot runner keeps what was stored. */
  keptDependabotRunner?: boolean;
  /** The AI scans, by GitHub's field name, each disabled when left out. */
  aiScan?: Record<string, string>;
  /** Fields of the AI scans a write leaves as they were. */
  keptAiScans?: string[];
  /** What a configured default setup was given. */
  codeScanningOptions?: Record<string, unknown>;
  /** Actions settings that are not GitHub's defaults, by path under `actions/`. */
  actions?: Record<string, Record<string, unknown>>;
  variables?: Array<{ name: string; value: string }>;
  /** The settings only GraphQL serves, by field name. */
  graphql?: Record<string, unknown>;
  workflows?: FakeWorkflow[];
  runs?: FakeRun[];
  runners?: FakeRunner[];
  interactionLimit?: FakeInteractionLimit;
}

export interface FakeWorkflow {
  id: number;
  name: string;
  path: string;
  state: string;
}

export interface FakeRun {
  id: number;
  name: string;
  run_number: number;
  head_branch: string;
  status: string;
  conclusion: string | null;
}

/** A limit on interactions, as GitHub answers it. */
export interface FakeInteractionLimit {
  limit: string;
  origin: string;
  expires_at?: string;
}

export interface FakeInstallation {
  id: number;
  app_slug: string;
  repository_selection: string;
  permissions: Record<string, string>;
  events: string[];
  suspended_at: string | null;
  created_at: string;
  updated_at: string;
  access_tokens_url?: string;
  html_url?: string;
}

export interface FakeRunner {
  id: number;
  name: string;
  os: string;
  status: string;
  busy: boolean;
  labels: Array<{ name: string }>;
  runner_group_id?: number;
  version?: string;
}

/** A delivery with what was sent and answered. A string id is answered as a number. */
export interface FakeDelivery {
  id: number | string;
  event: string;
  action: string | null;
  status: string;
  status_code: number;
  delivered_at: string;
  redelivery: boolean;
  request: { headers: Record<string, string>; payload: Record<string, unknown> };
  response: { headers: Record<string, string>; payload: string };
}

export interface FakeRunnerGroup {
  id: number;
  name: string;
  visibility: string;
  default?: boolean;
  inherited?: boolean;
  allows_public_repositories?: boolean;
  restricted_to_workflows?: boolean;
  selected_workflows?: string[];
  workflow_restrictions_read_only?: boolean;
  /** Ids of the repositories that may use it. */
  repositories?: number[];
}

export interface FakeVariable {
  name: string;
  value: string;
  visibility: string;
  /** Ids of the repositories that may use it. */
  repositories?: number[];
}

/** A secret as it was sent: the box is kept, and nothing opens it here. */
export interface FakeSecret {
  name: string;
  updated_at: string;
  encrypted_value: string;
  key_id: string;
}

export interface FakeOrganizationSecret extends FakeSecret {
  visibility: string;
  /** Ids of the repositories that may use it. */
  repositories?: number[];
}

/** A Pages site as GitHub answers it. */
export interface FakeSite {
  build_type: string;
  source?: { branch: string; path: string };
  cname: string | null;
  https_enforced: boolean;
  https_certificate?: { state: string };
}

/** An autolink or a deploy key. */
export type FakeEntry = { id: number } & Record<string, unknown>;

/** A webhook, holding its secret as it was sent so that losing it can be seen. */
export interface FakeHook {
  id: number;
  active: boolean;
  events: string[];
  updated_at: string;
  config: { url: string; content_type?: string; insecure_ssl?: string; secret?: string };
  deliveries?: FakeDelivery[];
}

export interface FakeInvitation {
  id?: number;
  login?: string | null;
  email?: string;
  role?: string;
  created_at?: string;
  failed_reason?: string;
}

/** A security configuration and what it is attached to. */
export interface FakeConfiguration {
  id: number;
  name: string;
  target_type: 'global' | 'organization' | 'enterprise';
  /** Its description, enforcement and settings. */
  held: Record<string, unknown>;
  default_for?: 'all' | 'public' | 'private_and_internal';
  /** The status of each attached repository, by name. */
  attached?: Record<string, string>;
}

export interface FakeOwner {
  /** The AI scans of the organization, by field name, each disabled when left out. */
  aiScan?: Record<string, string>;
  /** Where GitHub sends a request for a repository that moved, by its old name. */
  redirects?: Record<string, string>;
  interactionLimit?: FakeInteractionLimit;
  installations?: FakeInstallation[];
  /** Self-hosted runners of the organization. */
  runners?: FakeRunner[];
  securityConfigurations?: FakeConfiguration[];
  immutableReleases?: { enforced_repositories: string; repositories?: number[] };
  patterns?: {
    pattern_config_version: string | null;
    provider_pattern_overrides: Array<Record<string, unknown>>;
    custom_pattern_overrides: Array<Record<string, unknown>>;
  };
  outsideCollaborators?: string[];
  /** Invitations to the organization nobody has answered. */
  invitations?: FakeInvitation[];
  failedInvitations?: FakeInvitation[];
  /** Logins without two-factor authentication. */
  withoutTwoFactor?: string[];
  /** GitHub refuses to list the logins without two-factor authentication. */
  twoFactorHidden?: boolean;
  /** Actions settings that are not GitHub's defaults, by path under `actions/`. */
  actions?: Record<string, Record<string, unknown>>;
  runnerGroups?: FakeRunnerGroup[];
  variables?: FakeVariable[];
  secrets?: FakeOrganizationSecret[];
  dependabotSecrets?: FakeOrganizationSecret[];
  codespacesSecrets?: FakeOrganizationSecret[];
  copilotEffort?: FakeCopilotEffort;
  copilotRunner?: FakeCopilotRunner;
  pullRequestCap?: FakePullRequestCap;
  hooks?: FakeHook[];
  /** A change of events or activity drops the secret of a webhook. */
  dropsHookSecrets?: boolean;
  /** The default level, and the ids of the repositories Dependabot may read. */
  dependabotAccess?: {
    default_level?: string | null;
    repositories?: number[];
    /** Every page number is answered with the first page. */
    ignoresPage?: boolean;
  };
  /** Custom properties added to the OpenID Connect token. */
  oidcProperties?: Array<{ custom_property_name: string; inclusion_source: string }>;
  id: number;
  kind: 'org' | 'user';
  settings: Record<string, unknown>;
  repos: Record<string, FakeRepository>;
  properties: Record<string, Record<string, unknown>>;
  rulesets: Array<Record<string, unknown>>;
  /** Actions policies, as GitHub stores them. */
  actionsPolicies?: Array<Record<string, unknown>>;
  teams: Record<string, FakeTeam>;
  roles: Array<{
    id: number;
    name: string;
    users: string[];
    teams: string[];
    /** The level the role gives its teams on every repository. */
    base_role?: string;
  }>;
  /** Logins a collaborator grant invites instead of adding. */
  outsiders?: string[];
  /** Logins of the members who do not own the organization. */
  members?: string[];
  /** Logins of the organization owners. */
  admins?: string[];
  /** Custom repository roles that give admin access. */
  adminRoles?: string[];
}

export interface FakeState {
  /** Answer without `x-oauth-scopes`, as GitHub does to a token without classic scopes. */
  noScopes?: boolean;
  actor: string;
  /** No user is behind the token, as with one issued to an app installation. */
  installationToken?: boolean;
  /** Bot account GraphQL names for an installation token; refused when absent. */
  viewer?: string;
  owners: Record<string, FakeOwner>;
  /** Account ids by login. Any other account has id 500. */
  users?: Record<string, number>;
  /** App ids by slug. */
  apps?: Record<string, number>;
  /**
   * Status to answer with, by `METHOD /path`. `0` gets no answer at all, as
   * when the network fails.
   */
  failures: Record<string, number>;
  /** What a forced failure says, by route, in place of its status. */
  messages?: Record<string, string>;
  /** The `errors` entries a forced failure carries, by route. */
  errors?: Record<string, Array<Record<string, string>>>;
  nextId: number;
  requests: FakeRequest[];
  /** The `Authorization` header of each request, in the order received. */
  authorizations?: string[];
  /** Classic scopes GitHub reports for the token; every one when absent. */
  scopes?: string;
  /** The request budget GitHub reports; none when absent. */
  rateLimit?: { remaining: number; limit: number; reset: number };
  /**
   * The primary request limit: once `after` requests have been recorded, every
   * further one is refused with this status until `reset`, in epoch seconds.
   */
  spentLimit?: { after: number; status: 403 | 429; reset: number };
  /**
   * A token GitHub stops accepting: once `after` requests have been recorded,
   * every further one sent with it is answered 401.
   */
  revoked?: { token: string; after: number };
  /**
   * Requests, by `METHOD /path`, that are carried out and whose answer never
   * arrives. Each entry is used once.
   */
  lostAnswers?: string[];
  /** Requests, by `METHOD /path`, whose every answer arrives without its body. */
  emptyAnswers?: string[];
  /** How far ahead of the real one the clock of the process is. */
  minutesLater?: number;
  /** Keep repository requests open for a turn, and count how many coincide. */
  holdRepositoryRequests?: boolean;
  /** The most repositories that were being asked about at the same time. */
  mostRepositoriesAtOnce?: number;
  /** The most repository requests that were open at the same time, when they are held. */
  mostRequestsAtOnce?: number;
  /** Write the state back when the process exits and not at each request, for large runs. */
  savesOnExitOnly?: boolean;
}

export interface Answer {
  status: number;
  data?: unknown;
  /** The body as it is sent, for what `data` cannot say. */
  text?: string;
}

type Handler = (match: string[], body: Record<string, unknown>, query: URLSearchParams) => Answer;

const ok = (data: unknown = {}): Answer => ({ status: 200, data });
const empty: Answer = { status: 204 };
const missing: Answer = { status: 404, data: { message: 'Not Found' } };

const scansOff = { pr_scan: 'disabled', repository_scan: 'disabled' };

const runnerOf = ({ dependabotRunner }: FakeRepository): object =>
  dependabotRunner ?? { runner_type: 'standard', runner_labels: [], runner_group: null };

function routes(state: FakeState): Array<[string, Handler]> {
  const owner = (login: string): FakeOwner | undefined => named(state.owners, login);
  const repoOf = (login: string, name: string): FakeRepository | undefined =>
    named(owner(login)?.repos, name);
  const teamOf = (held: FakeOwner, slug: string): FakeTeam | undefined => named(held.teams, slug);
  const withRepo = (
    login: string,
    name: string,
    answer: (repo: FakeRepository) => Answer,
  ): Answer => {
    const repo = repoOf(login, name);
    return repo ? answer(repo) : missing;
  };
  const withWorkflow = (
    login: string,
    name: string,
    asked: string,
    answer: (workflow: FakeWorkflow) => Answer,
  ): Answer => {
    const found = repoOf(login, name)?.workflows?.find(
      (entry) => String(entry.id) === asked || entry.path.split('/').pop() === asked,
    );
    return found ? answer(found) : missing;
  };
  const withRun = (
    login: string,
    name: string,
    id: string,
    answer: (run: FakeRun) => Answer,
  ): Answer => {
    const found = repoOf(login, name)?.runs?.find((entry) => entry.id === Number(id));
    return found ? answer(found) : missing;
  };
  const withOrg = (login: string, answer: (org: FakeOwner) => Answer): Answer => {
    const found = owner(login);
    return found?.kind === 'org' ? answer(found) : missing;
  };
  const repositoryId = (login: string, name: string): number =>
    (owner(login)?.id ?? 0) * 1000 +
    Object.keys(owner(login)?.repos ?? {}).indexOf(keyOf(owner(login)?.repos, name) ?? '');
  const selection = (held: FakeOwner, login: string, ids: unknown): Answer => {
    const repositories = ((ids as number[] | undefined) ?? []).map((id) => ({
      id,
      name: Object.keys(held.repos).find((name) => repositoryId(login, name) === id),
    }));
    return ok({ total_count: repositories.length, repositories });
  };
  const repository = (login: string, name: string, repo: FakeRepository): unknown => ({
    id: repositoryId(login, name),
    name,
    owner: { login },
    full_name: `${login}/${keyOf(owner(login)?.repos, name) ?? name}`,
    visibility: 'public',
    private: false,
    archived: false,
    default_branch: 'main',
    has_pages: repo.pages !== undefined || repo.pagesHidden === true,
    description: null,
    homepage: null,
    topics: [],
    ...repo.settings,
  });
  const listed = (login: string, publicOnly = false): Answer => {
    const found = owner(login);
    return found
      ? ok(
          Object.entries(found.repos)
            .filter(([, repo]) => !publicOnly || repo.settings.private !== true)
            .map(([name, repo]) => repository(login, name, repo)),
        )
      : missing;
  };
  const stored = (
    list: Array<Record<string, unknown>>,
    body: Record<string, unknown>,
    id?: string,
  ): Answer => {
    if (id === undefined) {
      const created = { ...body, id: state.nextId++ };
      list.push(created);
      return ok(created);
    }
    const at = list.findIndex((entry) => entry.id === Number(id));
    if (at < 0) return missing;
    list[at] = { ...body, id: Number(id) };
    return ok(list[at]);
  };
  const byId = (list: Array<Record<string, unknown>>, id: string): Answer => {
    const found = list.find((entry) => entry.id === Number(id));
    return found ? ok(found) : missing;
  };
  type Policy = Record<string, unknown>;
  const policiesOf = (held: { actionsPolicies?: Policy[] }): Policy[] =>
    (held.actionsPolicies ??= []);
  /** The listing carries no conditions and no rules. */
  const policyList = (policies: Policy[]): Answer =>
    ok({
      total_count: policies.length,
      policies: policies.map(({ conditions: _, rules: __, ...summary }) => summary),
    });
  const repositoryTargets = ['repository_name', 'repository_id', 'repository_property'];
  const writtenPolicy = (
    policies: Policy[],
    source: { source_type: string; source: string },
    body: Record<string, unknown>,
    id?: string,
  ): Answer => {
    const at = policies.findIndex((entry) => entry.id === Number(id));
    if (id !== undefined && at < 0) return missing;
    const held = policies[at];
    const refused = (error: string): Answer => ({
      status: 422,
      data: { message: 'Validation Failed', errors: [error] },
    });
    if (policies.some((entry, index) => index !== at && entry.name === body.name)) {
      return refused('Name must be unique');
    }
    const sent = body.conditions as Record<string, unknown> | undefined;
    const targets = repositoryTargets.filter((target) => sent?.[target] !== undefined);
    if (source.source_type === 'Organization' && (sent || !held) && targets.length !== 1) {
      return refused('Exactly one repository condition is required');
    }
    const kept = (held?.conditions ?? {
      workflow_path: { include: ['~ALL'], exclude: [] },
    }) as Record<string, unknown>;
    const conditions = sent
      ? { workflow_path: sent.workflow_path ?? kept.workflow_path, ...sent }
      : kept;
    const path = conditions.workflow_path as { include: string[]; exclude: string[] };
    if (path.include.length === 0 && path.exclude.length === 0) {
      return refused('At least one included or excluded workflow path pattern is required.');
    }
    const written = {
      target: 'actions',
      enforcement: 'active',
      rules: [],
      ...held,
      ...body,
      ...source,
      conditions,
      id: held?.id ?? state.nextId++,
    };
    if (held) policies[at] = written;
    else policies.push(written);
    return ok(written);
  };
  const team = (slug: string, held: FakeTeam): unknown => ({
    id: held.id,
    slug,
    name: held.name,
    description: held.description ?? null,
    privacy: held.privacy ?? 'secret',
    notification_setting: held.notification_setting ?? 'notifications_enabled',
    parent: held.parent === undefined ? null : { slug: held.parent },
  });
  const userId = (login: string): number => named(state.users, login) ?? 500;
  const loginOf = (id: unknown): string =>
    Object.entries(state.users ?? {}).find(([, held]) => held === id)?.[0] ?? String(id);
  /** A team and every team under it. */
  const subtree = (held: FakeOwner, slug: string): string[] => {
    const found = [slug];
    for (const parent of found) {
      for (const [child, entry] of Object.entries(held.teams)) {
        if (entry.parent === parent && !found.includes(child)) found.push(child);
      }
    }
    return found;
  };
  /** The role somebody has on a team, members of its child teams included. */
  const roleOnTeam = (held: FakeOwner, slug: string, login: string): string | undefined => {
    const held_role = subtree(held, slug)
      .map((name) => named(teamOf(held, name)?.members, login))
      .find((entry) => entry !== undefined);
    if (held_role === undefined) return undefined;
    return includes(held.admins ?? [], login) ? 'maintainer' : held_role;
  };
  const includes = (list: string[], name: string): boolean =>
    without(list, name).length !== list.length;
  const roleUsers = (held: FakeOwner, id: string): unknown[] => {
    const found = role(held, id);
    const direct = found?.users ?? [];
    const inherited = (found?.teams ?? []).flatMap((slug) =>
      subtree(held, slug).flatMap((name) => Object.keys(teamOf(held, name)?.members ?? {})),
    );
    return [...new Set([...direct, ...inherited])].map((login) => ({
      login,
      assignment: !includes(direct, login)
        ? 'indirect'
        : includes(inherited, login)
          ? 'mixed'
          : 'direct',
    }));
  };
  const roleTeams = (held: FakeOwner, id: string): unknown[] => {
    const direct = role(held, id)?.teams ?? [];
    const all = direct.flatMap((slug) => subtree(held, slug));
    return [...new Set(all)].map((slug) => ({
      slug,
      assignment: includes(direct, slug) ? 'direct' : 'indirect',
    }));
  };
  const slugById = (id: unknown): string | undefined =>
    Object.values(state.owners)
      .flatMap((held) => Object.entries(held.teams))
      .find(([, team]) => team.id === id)?.[0];
  const environmentOf = (
    login: string,
    name: string,
    environmentName: string,
    answer: (held: Record<string, unknown>) => Answer,
  ): Answer =>
    withRepo(login, name, (held) => {
      const found = held.environments?.find(
        (entry) => String(entry.name).toLowerCase() === environmentName.toLowerCase(),
      );
      return found ? answer(found) : missing;
    });
  const listOf = <T>(held: Record<string, unknown>, key: string): T[] => (held[key] ??= []) as T[];
  /** Neither the list nor the single answer of GitHub holds a value. */
  const secretStores = [
    ['actions', 'secrets'],
    ['dependabot', 'dependabotSecrets'],
    ['codespaces', 'codespacesSecrets'],
  ] as const;
  /** The secret is masked in every answer. */
  /** The listing of deliveries, which leaves out what was sent and answered. */
  const deliveryList = (deliveries: FakeDelivery[]): Answer => ({
    status: 200,
    text: JSON.stringify(
      deliveries.map(({ request: _request, response: _response, ...summary }) => summary),
    ).replace(/"id":"(\d+)"/g, '"id":$1'),
  });
  const shown = ({ config, deliveries: _deliveries, ...hook }: FakeHook) => ({
    ...hook,
    config: { ...config, ...(config.secret === undefined ? {} : { secret: '********' }) },
  });
  const now = (): string => new Date(Date.now()).toISOString().replace(/\.\d+Z$/, 'Z');

  /**
   * The routes of one scope's webhooks. A `config` sent to the hook replaces
   * the stored one whole, while its own route changes single properties.
   */
  const hookRoutes = (
    base: string,
    parts: number,
    holding: (
      match: string[],
      answer: (held: { hooks?: FakeHook[]; dropsHookSecrets?: boolean }) => Answer,
    ) => Answer,
  ): Array<[string, Handler]> => {
    const withHook = (
      match: string[],
      answer: (held: { dropsHookSecrets?: boolean }, hook: FakeHook, list: FakeHook[]) => Answer,
    ): Answer =>
      holding(match, (held) => {
        const list = (held.hooks ??= []);
        const found = list.find((hook) => hook.id === Number(match[parts]));
        return found ? answer(held, found, list) : missing;
      });
    return [
      [`GET ${base}/hooks`, (match) => holding(match, (held) => ok((held.hooks ?? []).map(shown)))],
      [
        `GET ${base}/hooks/(\\d+)/deliveries`,
        (match, _body, query) =>
          withHook(match, (_held, hook) =>
            deliveryList((hook.deliveries ?? []).slice(0, Number(query.get('per_page') ?? 30))),
          ),
      ],
      [
        `GET ${base}/hooks/(\\d+)/deliveries/(\\d+)`,
        (match) =>
          withHook(match, (_held, hook) => {
            const found = hook.deliveries?.find((entry) => String(entry.id) === match[parts + 1]);
            return found ? ok(found) : missing;
          }),
      ],
      [
        `POST ${base}/hooks/(\\d+)/deliveries/(\\d+)/attempts`,
        (match) => withHook(match, () => ({ status: 202, data: {} })),
      ],
      [
        `POST ${base}/hooks`,
        (match, body) =>
          holding(match, (held) => {
            const list = (held.hooks ??= []);
            const hook: FakeHook = {
              id: (state.nextId += 1),
              active: (body.active as boolean | undefined) ?? true,
              events: (body.events as string[] | undefined) ?? ['push'],
              updated_at: now(),
              config: body.config as FakeHook['config'],
            };
            list.push(hook);
            return { status: 201, data: shown(hook) };
          }),
      ],
      [
        `PATCH ${base}/hooks/(\\d+)`,
        (match, body) =>
          withHook(match, (held, hook) => {
            if (body.config) hook.config = body.config as FakeHook['config'];
            if (body.events) hook.events = body.events as string[];
            if (body.active !== undefined) hook.active = body.active as boolean;
            if (held.dropsHookSecrets) delete hook.config.secret;
            hook.updated_at = now();
            return ok(shown(hook));
          }),
      ],
      [
        `PATCH ${base}/hooks/(\\d+)/config`,
        (match, body) =>
          withHook(match, (_held, hook) => {
            Object.assign(hook.config, body);
            hook.updated_at = now();
            return ok(shown(hook).config);
          }),
      ],
      [
        `DELETE ${base}/hooks/(\\d+)`,
        (match) =>
          withHook(match, (_held, hook, list) => {
            list.splice(list.indexOf(hook), 1);
            return empty;
          }),
      ],
    ];
  };

  /** The routes of one scope's limit on interactions. */
  const limitRoutes = (
    base: string,
    parts: number,
    origin: string,
    holding: (
      match: string[],
      answer: (held: { interactionLimit?: FakeInteractionLimit }) => Answer,
    ) => Answer,
  ): Array<[string, Handler]> => [
    [
      `GET ${base}/interaction-limits`,
      (match) => holding(match.slice(0, parts), (held) => ok(held.interactionLimit ?? {})),
    ],
    [
      `PUT ${base}/interaction-limits`,
      (match, body) =>
        holding(match.slice(0, parts), (held) => {
          held.interactionLimit = {
            limit: String(body.limit),
            origin,
            expires_at: '2027-01-01T00:00:00Z',
          };
          return ok(held.interactionLimit);
        }),
    ],
    [
      `DELETE ${base}/interaction-limits`,
      (match) =>
        holding(match.slice(0, parts), (held) => {
          delete held.interactionLimit;
          return empty;
        }),
    ],
  ];

  const copilotRepository = '/repos/([^/]+)/([^/]+)/copilot/code-review/settings';
  const copilotOrganization = '/orgs/([^/]+)/copilot/code-review';
  const copilotRoutes: Array<[string, Handler]> = [
    [
      `GET ${copilotRepository}`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) => (held.copilotCodeReview ? ok(held.copilotCodeReview) : missing)),
    ],
    [
      `PATCH ${copilotRepository}`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          const stored = held.copilotCodeReview;
          if (!stored) return missing;
          const { review_effort: effort, ...rest } = body;
          if (effort !== undefined) {
            stored.review_effort.configured = effort === 'inherit' ? null : String(effort);
          }
          Object.assign(stored, rest);
          return ok(stored);
        }),
    ],
    [
      `GET ${copilotOrganization}/settings`,
      ([o = '']) => withOrg(o, (held) => (held.copilotEffort ? ok(held.copilotEffort) : missing)),
    ],
    [
      `PATCH ${copilotOrganization}/settings`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          const stored = held.copilotEffort?.default_review_effort;
          if (!stored) return missing;
          const effort = String(body.default_review_effort);
          stored.configured = effort === 'inherit' ? null : effort;
          return ok(held.copilotEffort);
        }),
    ],
    [
      `GET ${copilotOrganization}/runner`,
      ([o = '']) => withOrg(o, (held) => (held.copilotRunner ? ok(held.copilotRunner) : missing)),
    ],
    [
      `PUT ${copilotOrganization}/runner`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          const labels = (body.runner_labels ?? []) as string[];
          const group = (body.runner_group_name ?? null) as string | null;
          const named = labels.length > 0 || group !== null;
          if (named !== (body.runner_type === 'labeled')) {
            return { status: 422, data: { message: 'Validation Failed' } };
          }
          held.copilotRunner = {
            runner_type: String(body.runner_type),
            runner_labels: labels,
            runner_group_name: group,
            allow_repository_customization: Boolean(body.allow_repository_customization),
            configured_by: 'code_review',
          };
          return ok(held.copilotRunner);
        }),
    ],
  ];

  const creationCap = 'interaction-limits/pulls/creation-cap';
  const bypassList = '/repos/([^/]+)/([^/]+)/interaction-limits/pulls/bypass-list';
  const capped = (
    held: { pullRequestCap?: FakePullRequestCap },
    method: string,
    body: Record<string, unknown>,
  ): Answer => {
    const stored = held.pullRequestCap;
    if (!stored) return { status: 405, data: { message: 'Method Not Allowed' } };
    if (method === 'PATCH') {
      if (typeof body.enabled !== 'boolean') {
        return { status: 422, data: { message: 'Validation Failed' } };
      }
      Object.assign(stored, body);
    }
    return ok(stored);
  };
  const capRoutes: Array<[string, Handler]> = [
    [
      `(GET|PATCH) /repos/([^/]+)/([^/]+)/${creationCap}`,
      ([method = '', o = '', r = ''], body) => withRepo(o, r, (held) => capped(held, method, body)),
    ],
    [
      `(GET|PATCH) /orgs/([^/]+)/${creationCap}`,
      ([method = '', o = ''], body) => withOrg(o, (held) => capped(held, method, body)),
    ],
    [
      `(GET|PUT|DELETE) ${bypassList}`,
      ([method = '', o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          const stored = held.pullRequestCapBypass;
          if (!stored) return missing;
          if (method === 'GET') return ok(stored.map((login, id) => ({ login, id })));
          const users = body.users as string[];
          const others = stored.filter(
            (login) => !users.some((user) => user.toLowerCase() === login.toLowerCase()),
          );
          const next = method === 'PUT' ? [...others, ...users] : others;
          if (next.length > 100) return { status: 422, data: { message: 'Validation Failed' } };
          held.pullRequestCapBypass = next;
          return empty;
        }),
    ],
  ];

  /** The routes of one scope's self-hosted runners. */
  const runnerRoutes = (
    base: string,
    parts: number,
    holding: (match: string[], answer: (held: { runners?: FakeRunner[] }) => Answer) => Answer,
  ): Array<[string, Handler]> => [
    [
      `GET ${base}/actions/runners`,
      (match) =>
        holding(match, (held) =>
          ok({ total_count: (held.runners ?? []).length, runners: held.runners ?? [] }),
        ),
    ],
    [
      `DELETE ${base}/actions/runners/(\\d+)`,
      (match) =>
        holding(match, (held) => {
          const at = held.runners?.findIndex((entry) => entry.id === Number(match[parts])) ?? -1;
          if (at < 0) return missing;
          held.runners?.splice(at, 1);
          return empty;
        }),
    ],
  ];

  /** The routes of entries that can be created and removed but not updated. */
  const entryRoutes = (
    route: string,
    member: 'autolinks' | 'deployKeys',
    unique: string,
    shown: (body: Record<string, unknown>) => Record<string, unknown>,
  ): Array<[string, Handler]> => [
    [`GET ${route}`, ([o = '', r = '']) => withRepo(o, r, (held) => ok(held[member] ?? []))],
    [
      `POST ${route}`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          if (member === 'deployKeys' && held.deployKeysDisabled) {
            return {
              status: 422,
              data: { message: 'Deploy keys are disabled for this repository' },
            };
          }
          const sent = JSON.stringify(body);
          const list = (held[member] ??= []);
          const entry = shown(body);
          const taken =
            member === 'autolinks'
              ? list
              : Object.values(owner(o)?.repos ?? {}).flatMap((repo) => repo.deployKeys ?? []);
          if (
            held.refusedEntries?.some((text) => sent.includes(text)) ||
            taken.some((other) => other[unique] === entry[unique])
          ) {
            return { status: 422, data: { message: `${unique} is already in use` } };
          }
          const created = { id: (state.nextId += 1), ...entry };
          list.push(created);
          return held.unansweredEntries?.some((text) => sent.includes(text))
            ? { status: 502, data: { message: 'bad gateway' } }
            : { status: 201, data: created };
        }),
    ],
    [
      `DELETE ${route}/(\\d+)`,
      ([o = '', r = '', id = '']) =>
        withRepo(o, r, (held) => {
          const list = held[member] ?? [];
          const at = list.findIndex((entry) => entry.id === Number(id));
          if (at < 0) return missing;
          list.splice(at, 1);
          return empty;
        }),
    ],
  ];

  const listedSecrets = (held: FakeSecret[] = []): Answer => {
    const secrets = held.map(({ name, updated_at }) => ({ name, updated_at }));
    return ok({ total_count: secrets.length, secrets });
  };
  const publicKey = (): Answer => ok({ key_id: KEY_ID, key: PUBLIC_KEY });
  const writtenSecret = (
    held: FakeSecret[],
    method: string,
    name: string,
    body: Record<string, unknown>,
  ): Answer => {
    const at = held.findIndex((entry) => entry.name === name.toUpperCase());
    if (method === 'DELETE') {
      if (at < 0) return missing;
      held.splice(at, 1);
      return empty;
    }
    if (body.key_id !== KEY_ID || typeof body.encrypted_value !== 'string') {
      return { status: 422, data: { message: 'Bad key' } };
    }
    const stored = {
      name: name.toUpperCase(),
      updated_at: new Date(Date.now()).toISOString().replace(/\.\d+Z$/, 'Z'),
      encrypted_value: body.encrypted_value,
      key_id: body.key_id,
    };
    if (at < 0) held.push(stored);
    else held[at] = stored;
    return at < 0 ? { status: 201, data: {} } : empty;
  };
  const slugOf = (name: string): string => name.toLowerCase().replace(/[^\w.-]+/g, '-');
  const without = (list: string[], name: string): string[] =>
    list.filter((entry) => entry.toLowerCase() !== name.toLowerCase());
  const drop = (record: Record<string, unknown> | undefined, name: string): void => {
    const key = keyOf(record, name);
    if (record && key !== undefined) delete record[key];
  };
  const teamFields = (held: FakeTeam, body: Record<string, unknown>): void => {
    const { parent_team_slug: parent, ...fields } = body;
    Object.assign(held, fields);
    if (typeof parent === 'string') held.parent = parent;
    else if (parent === null) delete held.parent;
  };
  const restrictions = (sent: unknown): unknown => {
    if (!sent) return undefined;
    const held = sent as { users?: string[]; teams?: string[]; apps?: string[] };
    return {
      users: (held.users ?? []).map((login) => ({ login })),
      teams: (held.teams ?? []).map((slug) => ({ slug })),
      apps: (held.apps ?? []).map((slug) => ({ slug })),
    };
  };
  const protection = (body: Record<string, unknown>): Record<string, unknown> => {
    const checks = body.required_status_checks as {
      strict: boolean;
      contexts?: string[];
      checks?: Array<{ context: string; app_id: number }>;
    } | null;
    const reviews = body.required_pull_request_reviews as Record<string, unknown> | null;
    const on = [
      'enforce_admins',
      'required_linear_history',
      'allow_force_pushes',
      'allow_deletions',
      'block_creations',
      'required_conversation_resolution',
      'lock_branch',
      'allow_fork_syncing',
    ];
    return {
      ...Object.fromEntries(on.map((key) => [key, { enabled: body[key] === true }])),
      ...(checks
        ? {
            required_status_checks: {
              strict: checks.strict,
              contexts: checks.contexts ?? (checks.checks ?? []).map((check) => check.context),
              checks:
                checks.checks ??
                (checks.contexts ?? []).map((context) => ({ context, app_id: null })),
            },
          }
        : {}),
      ...(reviews
        ? {
            required_pull_request_reviews: {
              ...reviews,
              dismissal_restrictions: restrictions(reviews.dismissal_restrictions),
              bypass_pull_request_allowances: restrictions(reviews.bypass_pull_request_allowances),
            },
          }
        : {}),
      restrictions: restrictions(body.restrictions),
    };
  };
  const environment = (held: Record<string, unknown>): Record<string, unknown> => {
    if (held.protection_rules !== undefined || held.reviewers === undefined) return held;
    const reviewers = held.reviewers as Array<{ type: string; id: number }>;
    return {
      name: held.name,
      protection_rules: [
        ...(reviewers.length > 0
          ? [
              {
                type: 'required_reviewers',
                prevent_self_review: held.prevent_self_review === true,
                reviewers: reviewers.map(({ type, id }) => ({
                  type,
                  reviewer:
                    type === 'Team' ? { id, slug: slugById(id) } : { id, login: loginOf(id) },
                })),
              },
            ]
          : []),
        ...(held.wait_timer ? [{ type: 'wait_timer', wait_timer: held.wait_timer }] : []),
      ],
      deployment_branch_policy: held.deployment_branch_policy ?? null,
    };
  };
  const hasBranch = (
    login: string,
    name: string,
    repo: FakeRepository,
    branch: string,
  ): boolean => {
    const held = repository(login, name, repo) as { default_branch: string };
    return branch === held.default_branch || (repo.branches ?? []).includes(branch);
  };
  const numbered = (
    list: Array<Record<string, unknown>>,
    key: string,
    value: string,
    answer: (at: number) => Answer,
  ): Answer => {
    const at = list.findIndex((entry) => sameLabel(entry[key], value));
    return at < 0 ? missing : answer(at);
  };
  const values = (properties: Record<string, unknown>, sent: unknown): void => {
    for (const entry of sent as Array<{ property_name: string; value: unknown }>) {
      properties[entry.property_name] = entry.value;
    }
  };
  const role = (org: FakeOwner, id: string): FakeOwner['roles'][number] | undefined =>
    org.roles.find((entry) => entry.id === Number(id));

  const repo = '/repos/([^/]+)/([^/]+)';
  const org = '/orgs/([^/]+)';

  /** What a configuration answers for the settings it was not given. */
  const unsetSettings = Object.fromEntries(
    [
      'advanced_security',
      'dependabot_alerts',
      'dependabot_security_updates',
      'code_scanning_default_setup',
      'code_scanning_delegated_alert_dismissal',
      'secret_scanning',
      'secret_scanning_push_protection',
      'private_vulnerability_reporting',
    ].map((name) => [name, 'disabled']),
  );
  /** Why an organization without the products refuses a configuration. */
  const refusedSettings = (body: Record<string, unknown>): Answer | undefined => {
    if ('code_security' in body || 'secret_protection' in body) {
      const message =
        'code_security or secret_protection options are only available on an unbundled Advanced Security plan.';
      return { status: 400, data: { message } };
    }
    if ('code_scanning_delegated_alert_dismissal' in body && body.advanced_security === undefined) {
      const message =
        'Invalid configuration: GitHub advanced security must be enabled when any GHAS feature is set to enabled';
      return { status: 422, data: { message } };
    }
    return undefined;
  };
  const configurations = (held: FakeOwner): FakeConfiguration[] =>
    (held.securityConfigurations ??= []);
  const configured = (
    o: string,
    id: string,
    answer: (held: FakeOwner, found: FakeConfiguration) => Answer,
  ): Answer =>
    withOrg(o, (held) => {
      const found = configurations(held).find((entry) => entry.id === Number(id));
      return found ? answer(held, found) : missing;
    });
  const namesById = (held: FakeOwner, login: string, ids: unknown): string[] =>
    Object.keys(held.repos).filter((name) => (ids as number[]).includes(repositoryId(login, name)));
  const forget = (held: FakeOwner, names: readonly string[]): void => {
    for (const { attached } of configurations(held)) {
      for (const name of names) delete attached?.[name];
    }
  };
  const securityRoutes = (): Array<
    [string, (match: string[], body: Record<string, unknown>) => Answer]
  > => {
    const base = `${org}/code-security/configurations`;
    const immutable = `${org}/settings/immutable-releases`;
    const patterns = `${org}/secret-scanning/pattern-configurations`;
    return [
      [
        `GET ${base}`,
        ([o = '']) =>
          withOrg(o, (held) =>
            ok(
              configurations(held).map(({ id, name, target_type, held: stored }) => ({
                id,
                name,
                target_type,
                ...stored,
              })),
            ),
          ),
      ],
      [
        `POST ${base}`,
        ([o = ''], body) =>
          withOrg(o, (held) => {
            const refusal = refusedSettings(body);
            if (refusal) return refusal;
            const { name, ...stored } = body;
            const id = state.nextId++;
            configurations(held).push({
              id,
              name: String(name),
              target_type: 'organization',
              held: {
                enforcement: 'enforced',
                dependency_graph: 'enabled',
                ...unsetSettings,
                ...stored,
              },
            });
            return { status: 201, data: { id, name } };
          }),
      ],
      [
        `GET ${base}/defaults`,
        ([o = '']) =>
          withOrg(o, (held) =>
            ok(
              configurations(held).flatMap(({ id, default_for: kind }) =>
                kind ? [{ default_for_new_repos: kind, configuration: { id } }] : [],
              ),
            ),
          ),
      ],
      [
        `DELETE ${base}/detach`,
        ([o = ''], body) =>
          withOrg(o, (held) => {
            forget(held, namesById(held, o, body.selected_repository_ids));
            return empty;
          }),
      ],
      [
        `PATCH ${base}/(\\d+)`,
        ([o = '', id = ''], body) =>
          configured(o, id, (_held, found) => {
            const refusal = refusedSettings(body);
            if (refusal) return refusal;
            const { name, ...stored } = body;
            if (typeof name === 'string') found.name = name;
            Object.assign(found.held, stored);
            return ok();
          }),
      ],
      [
        `DELETE ${base}/(\\d+)`,
        ([o = '', id = '']) =>
          configured(o, id, (held, found) => {
            held.securityConfigurations = configurations(held).filter((entry) => entry !== found);
            return empty;
          }),
      ],
      [
        `PUT ${base}/(\\d+)/defaults`,
        ([o = '', id = ''], body) =>
          configured(o, id, (_held, found) => {
            const kind = String(body.default_for_new_repos);
            if (kind === 'none') delete found.default_for;
            else found.default_for = kind as NonNullable<FakeConfiguration['default_for']>;
            return ok();
          }),
      ],
      [
        `GET ${base}/(\\d+)/repositories`,
        ([o = '', id = '']) =>
          configured(o, id, (_held, found) =>
            ok(
              Object.entries(found.attached ?? {}).map(([name, status]) => ({
                status,
                repository: { id: repositoryId(o, name), name },
              })),
            ),
          ),
      ],
      [
        `POST ${base}/(\\d+)/attach`,
        ([o = '', id = ''], body) =>
          configured(o, id, (held, found) => {
            const names = namesById(held, o, body.selected_repository_ids);
            forget(held, names);
            found.attached ??= {};
            const status = found.held.enforcement === 'unenforced' ? 'attached' : 'enforced';
            for (const name of names) found.attached[name] = status;
            return { status: 202, data: {} };
          }),
      ],
      [
        `GET ${immutable}`,
        ([o = '']) =>
          withOrg(o, (held) =>
            ok({
              enforced_repositories: held.immutableReleases?.enforced_repositories ?? 'none',
            }),
          ),
      ],
      [
        `PUT ${immutable}`,
        ([o = ''], body) =>
          withOrg(o, (held) => {
            const policy = (held.immutableReleases ??= { enforced_repositories: 'none' });
            policy.enforced_repositories = String(body.enforced_repositories);
            if (body.selected_repository_ids) {
              policy.repositories = body.selected_repository_ids as number[];
            }
            return empty;
          }),
      ],
      [
        `(GET|PUT) ${immutable}/repositories`,
        ([method = '', o = ''], body) =>
          withOrg(o, (held) => {
            const policy = held.immutableReleases;
            if (policy?.enforced_repositories !== 'selected') {
              return { status: 409, data: { message: 'Conflict' } };
            }
            if (method === 'GET') return selection(held, o, policy.repositories);
            policy.repositories = body.selected_repository_ids as number[];
            return empty;
          }),
      ],
      [`GET ${patterns}`, ([o = '']) => withOrg(o, (held) => ok(held.patterns ?? {}))],
      [
        `PATCH ${patterns}`,
        ([o = ''], body) =>
          withOrg(o, (held) => {
            const stored = held.patterns;
            if (!stored) return missing;
            if ((body.pattern_config_version ?? null) !== stored.pattern_config_version) {
              return { status: 409, data: { message: 'Version mismatch' } };
            }
            for (const [list, field] of [
              [stored.provider_pattern_overrides, 'provider_pattern_settings'],
              [stored.custom_pattern_overrides, 'custom_pattern_settings'],
            ] as const) {
              for (const sent of (body[field] ?? []) as Array<Record<string, unknown>>) {
                const found = list.find((entry) => entry.token_type === sent.token_type);
                if (found) found.setting = sent.push_protection_setting;
              }
            }
            stored.pattern_config_version = `${String(stored.pattern_config_version)}+`;
            return ok();
          }),
      ],
    ];
  };

  return [
    [
      'GET /user',
      () =>
        state.installationToken
          ? { status: 403, data: { message: 'Resource not accessible by integration' } }
          : ok({ login: state.actor, id: 1 }),
    ],
    [
      'GET /user/repos',
      () =>
        state.installationToken
          ? { status: 403, data: { message: 'Resource not accessible by integration' } }
          : listed(state.actor),
    ],
    [
      'GET /installation/repositories',
      () => {
        if (!state.installationToken) return { status: 403, data: { message: 'Forbidden' } };
        const repositories = Object.entries(state.owners).flatMap(([login, held]) =>
          Object.entries(held.repos).map(([name, held]) => repository(login, name, held)),
        );
        return ok({ total_count: repositories.length, repositories });
      },
    ],
    ['GET /users/([^/]+)/repos', ([login = '']) => listed(login, true)],
    [
      'GET /users/([^/]+)',
      ([login = '']) => {
        const found = owner(login);
        if (found?.kind === 'org') return missing;
        return ok({ login, id: found?.id ?? userId(login) });
      },
    ],
    [`GET ${org}`, ([o = '']) => withOrg(o, (held) => ok({ id: held.id, ...held.settings }))],
    [
      `PATCH ${org}`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          Object.assign(held.settings, body);
          return ok();
        }),
    ],
    [`GET ${org}/repos`, ([o = '']) => listed(o)],
    [
      `GET ${repo}`,
      ([o = '', r = '']) => {
        const moved = named(owner(o)?.redirects, r);
        return moved === undefined
          ? withRepo(o, r, (held) => ok(repository(o, r, held)))
          : ok({
              id: 1,
              name: moved.slice(moved.indexOf('/') + 1),
              owner: { login: moved.slice(0, moved.indexOf('/')) },
              full_name: moved,
              visibility: 'public',
              default_branch: 'main',
              topics: [],
            });
      },
    ],
    [
      `GET ${repo}/actions/workflows/([^/]+)`,
      ([o = '', r = '', id = '']) => withWorkflow(o, r, id, (workflow) => ok(workflow)),
    ],
    [
      `PUT ${repo}/actions/workflows/([^/]+)/(enable|disable)`,
      ([o = '', r = '', id = '', action = '']) =>
        withWorkflow(o, r, id, (workflow) => {
          workflow.state = action === 'enable' ? 'active' : 'disabled_manually';
          return empty;
        }),
    ],
    [
      `POST ${repo}/actions/workflows/([^/]+)/dispatches`,
      ([o = '', r = '', id = '']) =>
        withWorkflow(o, r, id, () => {
          const run = state.nextId++;
          const page = `https://github.com/${o}/${r}/actions/runs/${run}`;
          return ok({
            workflow_run_id: run,
            run_url: `https://api.github.com/repos/${o}/${r}/actions/runs/${run}`,
            html_url: page,
          });
        }),
    ],
    [
      `GET ${repo}/actions/runs/(\\d+)`,
      ([o = '', r = '', id = '']) => withRun(o, r, id, (run) => ok(run)),
    ],
    [
      `POST ${repo}/actions/runs/(\\d+)/cancel`,
      ([o = '', r = '', id = '']) =>
        withRun(o, r, id, (run) => {
          if (run.status === 'completed') {
            return { status: 409, data: { message: 'Cannot cancel a completed workflow run' } };
          }
          run.status = 'completed';
          run.conclusion = 'cancelled';
          return { status: 202, data: {} };
        }),
    ],
    [
      `POST ${repo}/actions/runs/(\\d+)/(?:rerun|rerun-failed-jobs)`,
      ([o = '', r = '', id = '']) =>
        withRun(o, r, id, (run) => {
          run.status = 'queued';
          run.conclusion = null;
          return { status: 201, data: {} };
        }),
    ],
    [
      `DELETE ${org}/invitations/(\\d+)`,
      ([o = '', id = '']) =>
        withOrg(o, (held) => {
          const at = held.invitations?.findIndex((entry) => entry.id === Number(id)) ?? -1;
          if (at < 0) return missing;
          held.invitations?.splice(at, 1);
          return empty;
        }),
    ],
    [
      `PATCH ${repo}`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          const { name, security_and_analysis: analysis, ...settings } = body;
          Object.assign(held.settings, settings);
          if (analysis) {
            const taken = Object.entries(analysis as object).filter(
              ([field]) => !held.unofferedAnalysis?.includes(field),
            );
            held.settings.security_and_analysis = {
              ...(held.settings.security_and_analysis as object | undefined),
              ...Object.fromEntries(taken),
            };
          }
          const answered =
            analysis && !held.unansweredAnalysis
              ? { security_and_analysis: held.settings.security_and_analysis }
              : {};
          const repos = owner(o)?.repos;
          if (repos && typeof name === 'string') {
            /** GitHub replaces what a repository name cannot hold. */
            const given = name.replace(/[^\w.-]+/g, '-');
            delete repos[keyOf(repos, r) ?? r];
            repos[given] = held;
            return ok({ name: given, ...answered });
          }
          return ok(answered);
        }),
    ],
    [
      `PUT ${repo}/topics`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          held.settings.topics = body.names;
          return ok();
        }),
    ],
    [
      `GET ${repo}/contents/(.+)`,
      ([o = '', r = '', path = '']) =>
        withRepo(o, r, (held) => {
          const files = held.files ?? {};
          const content = files[path];
          if (content !== undefined) {
            return ok({ content: Buffer.from(content).toString('base64'), encoding: 'base64' });
          }
          const inside = Object.keys(files).filter((file) => file.startsWith(`${path}/`));
          if (inside.length === 0) return missing;
          return ok(
            inside.map((file) => ({ name: file.slice(path.length + 1), path: file, type: 'file' })),
          );
        }),
    ],
    [
      `PUT ${repo}/contents/(.+)`,
      ([o = '', r = '', path = ''], body) =>
        withRepo(o, r, (held) => {
          const branch = body.branch === undefined ? undefined : String(body.branch);
          if (branch !== undefined && !hasBranch(o, r, held, branch)) return missing;
          (held.files ??= {})[path] = Buffer.from(String(body.content), 'base64').toString();
          return ok();
        }),
    ],
    [
      `GET ${repo}/environments`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) => {
          const environments = (held.environments ?? []).map(environment);
          return ok({ total_count: environments.length, environments });
        }),
    ],
    [
      `GET ${repo}/environments/(.+)/deployment-branch-policies`,
      ([o = '', r = '', e = '']) =>
        environmentOf(o, r, e, (held) => {
          const patterns = listOf(held, 'branch_policies');
          return ok({ total_count: patterns.length, branch_policies: patterns });
        }),
    ],
    [
      `POST ${repo}/environments/(.+)/deployment-branch-policies`,
      ([o = '', r = '', e = ''], body) =>
        environmentOf(o, r, e, (held) => {
          const patterns = listOf<{ id: number; name: unknown; type: unknown }>(
            held,
            'branch_policies',
          );
          const found = patterns.find((p) => p.name === body.name && p.type === body.type);
          if (found) return ok(found);
          const stored = { id: state.nextId++, name: body.name, type: body.type };
          patterns.push(stored);
          return ok(stored);
        }),
    ],
    [
      `DELETE ${repo}/environments/(.+)/deployment-branch-policies/([^/]+)`,
      ([o = '', r = '', e = '', id = '']) =>
        environmentOf(o, r, e, (held) => {
          const patterns = listOf<Record<string, unknown>>(held, 'branch_policies');
          return numbered(patterns, 'id', id, (at) => {
            patterns.splice(at, 1);
            return empty;
          });
        }),
    ],
    [
      `GET ${repo}/environments/(.+)/deployment_protection_rules/apps`,
      ([o = '', r = '', e = '']) =>
        environmentOf(o, r, e, () => {
          const apps = Object.entries(state.apps ?? {}).map(([slug, id]) => ({ id, slug }));
          return ok({
            total_count: apps.length,
            available_custom_deployment_protection_rule_integrations: apps,
          });
        }),
    ],
    [
      `GET ${repo}/environments/(.+)/deployment_protection_rules`,
      ([o = '', r = '', e = '']) =>
        environmentOf(o, r, e, (held) => {
          const rules = listOf(held, 'protection_apps');
          return ok({ total_count: rules.length, custom_deployment_protection_rules: rules });
        }),
    ],
    [
      `POST ${repo}/environments/(.+)/deployment_protection_rules`,
      ([o = '', r = '', e = ''], body) =>
        environmentOf(o, r, e, (held) => {
          const app = Object.entries(state.apps ?? {}).find(([, id]) => id === body.integration_id);
          if (!app) return { status: 422, data: { message: 'Validation Failed' } };
          const rule = { id: state.nextId++, enabled: true, app: { id: app[1], slug: app[0] } };
          listOf(held, 'protection_apps').push(rule);
          return { status: 201, data: rule };
        }),
    ],
    [
      `DELETE ${repo}/environments/(.+)/deployment_protection_rules/([^/]+)`,
      ([o = '', r = '', e = '', id = '']) =>
        environmentOf(o, r, e, (held) => {
          const rules = listOf<Record<string, unknown>>(held, 'protection_apps');
          return numbered(rules, 'id', id, (at) => {
            rules.splice(at, 1);
            return empty;
          });
        }),
    ],
    [
      `GET ${repo}/environments/(.+)/variables`,
      ([o = '', r = '', e = '']) =>
        environmentOf(o, r, e, (held) => {
          const variables = listOf(held, 'variables');
          return ok({ total_count: variables.length, variables });
        }),
    ],
    [
      `POST ${repo}/environments/(.+)/variables`,
      ([o = '', r = '', e = ''], body) =>
        environmentOf(o, r, e, (held) => {
          listOf(held, 'variables').push({
            name: String(body.name).toUpperCase(),
            value: String(body.value),
          });
          return { status: 201, data: {} };
        }),
    ],
    [
      `(PATCH|DELETE) ${repo}/environments/(.+)/variables/([^/]+)`,
      ([method = '', o = '', r = '', e = '', name = ''], body) =>
        environmentOf(o, r, e, (held) => {
          const list = listOf<{ name: string; value: string }>(held, 'variables');
          const at = list.findIndex((entry) => entry.name === name.toUpperCase());
          const found = list[at];
          if (!found) return missing;
          if (method === 'DELETE') list.splice(at, 1);
          else found.value = String(body.value);
          return empty;
        }),
    ],
    ...secretStores.flatMap(([product, member]): Array<[string, Handler]> => [
      [
        `GET ${repo}/${product}/secrets`,
        ([o = '', r = '']) => withRepo(o, r, (held) => listedSecrets(held[member])),
      ],
      [`GET ${repo}/${product}/secrets/public-key`, publicKey],
      [
        `(PUT|DELETE) ${repo}/${product}/secrets/([^/]+)`,
        ([method = '', o = '', r = '', name = ''], body) =>
          withRepo(o, r, (held) => writtenSecret((held[member] ??= []), method, name, body)),
      ],
    ]),
    [
      `GET ${repo}/environments/(.+)/secrets`,
      ([o = '', r = '', e = '']) =>
        environmentOf(o, r, e, (held) => listedSecrets(listOf(held, 'secrets'))),
    ],
    [
      `GET ${repo}/environments/(.+)/secrets/public-key`,
      ([o = '', r = '', e = '']) => environmentOf(o, r, e, publicKey),
    ],
    [
      `(PUT|DELETE) ${repo}/environments/(.+)/secrets/([^/]+)`,
      ([method = '', o = '', r = '', e = '', name = ''], body) =>
        environmentOf(o, r, e, (held) =>
          writtenSecret(listOf(held, 'secrets'), method, name, body),
        ),
    ],
    [
      `DELETE ${repo}/environments/(.+)`,
      ([o = '', r = '', e = '']) =>
        environmentOf(o, r, e, (found) =>
          withRepo(o, r, (held) => {
            held.environments = held.environments?.filter((entry) => entry !== found) ?? [];
            return empty;
          }),
        ),
    ],
    [
      `PUT ${repo}/environments/(.+)`,
      ([o = '', r = '', name = ''], body) =>
        withRepo(o, r, (held) => {
          const list = (held.environments ??= []);
          const at = list.findIndex((entry) => sameLabel(entry.name, name));
          const { branch_policies, protection_apps, variables, secrets } = list[at] ?? {};
          const stored = {
            name: list[at]?.name ?? name,
            ...body,
            branch_policies,
            protection_apps,
            variables,
            secrets,
          };
          if (at < 0) list.push(stored);
          else list[at] = stored;
          return ok(stored);
        }),
    ],
    [
      `GET ${repo}/branches`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) => {
          const { default_branch } = repository(o, r, held) as { default_branch: string };
          return ok(
            [default_branch, ...(held.branches ?? [])].map((name) => ({
              name,
              protected: held.protection?.[name] !== undefined,
            })),
          );
        }),
    ],
    [
      `DELETE ${repo}/branches/([^/]+)/protection`,
      ([o = '', r = '', branch = '']) =>
        withRepo(o, r, (held) => {
          if (!held.protection?.[branch]) return missing;
          delete held.protection[branch];
          return empty;
        }),
    ],
    [
      `GET ${repo}/environments/([^/]+)`,
      ([o = '', r = '', name = '']) => environmentOf(o, r, name, (found) => ok(environment(found))),
    ],
    [
      `GET ${repo}/labels/([^/]+)`,
      ([o = '', r = '', name = '']) =>
        withRepo(o, r, (held) =>
          numbered(held.labels ?? [], 'name', name, (at) => ok(held.labels?.[at])),
        ),
    ],
    [
      `DELETE ${repo}/rulesets/(\\d+)`,
      ([o = '', r = '', id = '']) =>
        withRepo(o, r, (held) => {
          held.rulesets = held.rulesets.filter((entry) => entry.id !== Number(id));
          return empty;
        }),
    ],
    [
      `DELETE ${org}/rulesets/(\\d+)`,
      ([o = '', id = '']) =>
        withOrg(o, (held) => {
          held.rulesets = held.rulesets.filter((entry) => entry.id !== Number(id));
          return empty;
        }),
    ],
    [
      `GET ${org}/properties/schema/([^/]+)`,
      ([o = '', name = '']) =>
        withOrg(o, (held) => {
          const found = held.properties[name];
          return found ? ok({ property_name: name, ...found }) : missing;
        }),
    ],
    [
      `GET ${repo}/branches/([^/]+)`,
      ([o = '', r = '', branch = '']) =>
        withRepo(o, r, (held) => (hasBranch(o, r, held, branch) ? ok({ name: branch }) : missing)),
    ],
    [
      `POST ${repo}/branches/([^/]+)/rename`,
      ([o = '', r = '', branch = ''], body) =>
        withRepo(o, r, (held) => {
          const to = String(body.new_name);
          held.settings.default_branch = to;
          const kept = held.protection?.[branch];
          if (held.protection && kept) {
            held.protection[to] = kept;
            delete held.protection[branch];
          }
          return ok({ name: to });
        }),
    ],
    [`GET ${repo}/git/ref/heads/(.+)`, () => ok({ object: { sha: '0'.repeat(40) } })],
    [
      `POST ${repo}/git/refs`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          const branch = String(body.ref).replace('refs/heads/', '');
          if (held.refusedBranches?.includes(branch)) {
            return { status: 422, data: { message: 'Validation Failed' } };
          }
          if (hasBranch(o, r, held, branch)) {
            return { status: 422, data: { message: 'Reference already exists' } };
          }
          (held.branches ??= []).push(branch);
          return ok();
        }),
    ],
    [
      `GET ${repo}/branches/([^/]+)/protection`,
      ([o = '', r = '', branch = '']) =>
        withRepo(o, r, (held) => {
          const kept = held.protection?.[branch];
          if (kept) return ok(kept);
          return hasBranch(o, r, held, branch)
            ? { status: 404, data: { message: 'Branch not protected' } }
            : missing;
        }),
    ],
    [
      `PUT ${repo}/branches/([^/]+)/protection`,
      ([o = '', r = '', branch = ''], body) =>
        withRepo(o, r, (held) => {
          if (!hasBranch(o, r, held, branch)) return missing;
          const signatures = held.protection?.[branch]?.required_signatures;
          (held.protection ??= {})[branch] = {
            ...protection(body),
            ...(signatures === undefined ? {} : { required_signatures: signatures }),
          };
          return ok();
        }),
    ],
    [
      `(POST|DELETE) ${repo}/branches/([^/]+)/protection/required_signatures`,
      ([method = '', o = '', r = '', branch = '']) =>
        withRepo(o, r, (held) => {
          const kept = held.protection?.[branch];
          if (!kept) return missing;
          kept.required_signatures = { enabled: method === 'POST' };
          return ok();
        }),
    ],
    [
      `GET ${repo}/collaborators`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) =>
          ok(
            Object.entries(held.collaborators ?? {}).map(([login, role_name]) => ({
              login,
              role_name,
            })),
          ),
        ),
    ],
    [
      `PUT ${repo}/collaborators/([^/]+)`,
      ([o = '', r = '', login = ''], body) =>
        withRepo(o, r, (held) => {
          const role = { pull: 'read', push: 'write' }[String(body.permission)];
          const granted = role ?? String(body.permission);
          if (owner(o)?.outsiders?.includes(login)) {
            (held.invitations ??= []).push({ id: state.nextId++, login, permissions: granted });
          } else {
            (held.collaborators ??= {})[keyOf(held.collaborators, login) ?? login] = granted;
          }
          return empty;
        }),
    ],
    [
      `DELETE ${repo}/collaborators/([^/]+)`,
      ([o = '', r = '', login = '']) =>
        withRepo(o, r, (held) => {
          drop(held.collaborators, login);
          return empty;
        }),
    ],
    [
      `GET ${repo}/invitations`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) =>
          ok(
            (held.invitations ?? []).map(({ id, login, permissions, expired }) => ({
              id,
              permissions,
              expired: expired ?? false,
              invitee: { login },
            })),
          ),
        ),
    ],
    [
      `PATCH ${repo}/invitations/(\\d+)`,
      ([o = '', r = '', id = ''], body) =>
        withRepo(o, r, (held) =>
          numbered(held.invitations ?? [], 'id', id, (at) => {
            const invitation = held.invitations?.[at];
            if (invitation) invitation.permissions = String(body.permissions);
            return ok();
          }),
        ),
    ],
    [
      `DELETE ${repo}/invitations/(\\d+)`,
      ([o = '', r = '', id = '']) =>
        withRepo(o, r, (held) => {
          held.invitations = (held.invitations ?? []).filter((entry) => entry.id !== Number(id));
          return empty;
        }),
    ],
    [
      `GET ${repo}/teams`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) =>
          ok(
            teamsWithAccess(owner(o), held).map(({ slug, permission, source }) => ({
              slug,
              permission,
              permissions: {
                admin: permission === 'admin' || !!owner(o)?.adminRoles?.includes(permission),
              },
              access_source: source,
            })),
          ),
        ),
    ],
    [
      `PUT ${org}/teams/([^/]+)/repos/([^/]+)/([^/]+)`,
      ([, slug = '', o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          (held.teams ??= {})[slug] = String(body.permission);
          return empty;
        }),
    ],
    [
      `DELETE ${org}/teams/([^/]+)/repos/([^/]+)/([^/]+)`,
      ([, slug = '', o = '', r = '']) =>
        withRepo(o, r, (held) => {
          drop(held.teams, slug);
          return empty;
        }),
    ],
    [`GET ${repo}/labels`, ([o = '', r = '']) => withRepo(o, r, (held) => ok(held.labels ?? []))],
    [
      `POST ${repo}/labels`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          (held.labels ??= []).push({ color: 'ededed', ...body });
          return ok();
        }),
    ],
    [
      `PATCH ${repo}/labels/([^/]+)`,
      ([o = '', r = '', name = ''], body) =>
        withRepo(o, r, (held) =>
          numbered(held.labels ?? [], 'name', name, (at) => {
            const { new_name: renamed, ...fields } = body;
            Object.assign(held.labels?.[at] ?? {}, fields, renamed ? { name: renamed } : {});
            return ok();
          }),
        ),
    ],
    [
      `DELETE ${repo}/labels/([^/]+)`,
      ([o = '', r = '', name = '']) =>
        withRepo(o, r, (held) =>
          numbered(held.labels ?? [], 'name', name, (at) => {
            held.labels?.splice(at, 1);
            return empty;
          }),
        ),
    ],
    [
      `GET ${repo}/milestones`,
      ([o = '', r = '']) => withRepo(o, r, (held) => ok(held.milestones ?? [])),
    ],
    [
      `POST ${repo}/milestones`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          (held.milestones ??= []).push({ state: 'open', ...body, number: state.nextId++ });
          return ok();
        }),
    ],
    [
      `PATCH ${repo}/milestones/(\\d+)`,
      ([o = '', r = '', number = ''], body) =>
        withRepo(o, r, (held) =>
          numbered(held.milestones ?? [], 'number', number, (at) => {
            Object.assign(held.milestones?.[at] ?? {}, body);
            return ok();
          }),
        ),
    ],
    [
      `DELETE ${repo}/milestones/(\\d+)`,
      ([o = '', r = '', number = '']) =>
        withRepo(o, r, (held) =>
          numbered(held.milestones ?? [], 'number', number, (at) => {
            held.milestones?.splice(at, 1);
            return empty;
          }),
        ),
    ],
    [
      `GET ${org}/properties/values`,
      ([o = '']) =>
        withOrg(o, (held) =>
          ok(
            Object.entries(held.repos).map(([repository_name, entry]) => ({
              repository_name,
              properties: Object.entries(entry.properties).map(([property_name, value]) => ({
                property_name,
                value,
              })),
            })),
          ),
        ),
    ],
    [
      `GET ${org}/members`,
      ([o = ''], _body, query) =>
        withOrg(o, (held) => {
          const logins = (list: string[] = []): Answer => ok(list.map((login) => ({ login })));
          if (query.get('filter') === '2fa_disabled') {
            return held.twoFactorHidden
              ? { status: 403, data: { message: 'Only owners can use this filter.' } }
              : logins(held.withoutTwoFactor);
          }
          return logins(query.get('role') === 'admin' ? held.admins : held.members);
        }),
    ],
    [
      `GET ${org}/memberships/([^/]+)`,
      ([o = '', login = '']) =>
        withOrg(o, (held) => {
          if (includes(held.admins ?? [], login)) return ok({ state: 'active', role: 'admin' });
          const joined = Object.values(held.teams).some((entry) => named(entry.members, login));
          return joined ? ok({ state: 'active', role: 'member' }) : missing;
        }),
    ],
    [
      `GET ${org}/teams/([^/]+)/memberships/([^/]+)`,
      ([o = '', slug = '', login = '']) =>
        withOrg(o, (held) => {
          const found = roleOnTeam(held, slug, login);
          return found === undefined ? missing : ok({ state: 'active', role: found });
        }),
    ],
    [
      `DELETE ${org}/memberships/([^/]+)`,
      ([o = '', login = '']) =>
        withOrg(o, (held) => {
          held.members = without(held.members ?? [], login);
          held.invitations = held.invitations?.filter((invitation) => invitation.login !== login);
          return empty;
        }),
    ],
    [
      `GET ${org}/outside_collaborators`,
      ([o = '']) =>
        withOrg(o, (held) => ok((held.outsideCollaborators ?? []).map((login) => ({ login })))),
    ],
    [
      `PUT ${org}/outside_collaborators/([^/]+)`,
      ([o = '', login = '']) =>
        withOrg(o, (held) => {
          held.members = without(held.members ?? [], login);
          (held.outsideCollaborators ??= []).push(login);
          return empty;
        }),
    ],
    [`GET ${org}/invitations`, ([o = '']) => withOrg(o, (held) => ok(held.invitations ?? []))],
    [
      `GET ${org}/failed_invitations`,
      ([o = '']) => withOrg(o, (held) => ok(held.failedInvitations ?? [])),
    ],
    [`POST ${org}/invitations`, ([o = '']) => withOrg(o, () => ok({ id: 1 }))],
    [
      `GET ${repo}/vulnerability-alerts`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) => (held.toggles?.['vulnerability-alerts'] ? empty : missing)),
    ],
    [
      `GET ${repo}/(automated-security-fixes|private-vulnerability-reporting)`,
      ([o = '', r = '', toggle = '']) =>
        withRepo(o, r, (held) => ok({ enabled: held.toggles?.[toggle] === true })),
    ],
    [
      `GET ${repo}/immutable-releases`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) =>
          ok({
            enabled: held.toggles?.['immutable-releases'] === true,
            enforced_by_owner: false,
          }),
        ),
    ],
    [
      `(PUT|DELETE) ${repo}/(vulnerability-alerts|automated-security-fixes|private-vulnerability-reporting|immutable-releases)`,
      ([method = '', o = '', r = '', toggle = '']) =>
        withRepo(o, r, (held) => {
          (held.toggles ??= {})[toggle] = method === 'PUT';
          return empty;
        }),
    ],
    [
      `GET ${repo}/dependabot/runner-settings`,
      ([o = '', r = '']) => withRepo(o, r, (held) => ok(runnerOf(held))),
    ],
    [
      `PUT ${repo}/dependabot/runner-settings`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          if (!held.keptDependabotRunner) {
            held.dependabotRunner = {
              runner_type: String(body.runner_type),
              runner_labels: (body.runner_labels ?? []) as string[],
              runner_group: (body.runner_group ?? null) as string | null,
            };
          }
          return ok(runnerOf(held));
        }),
    ],
    [
      `GET ${repo}/code-scanning/ai-scan`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) =>
          ok({ ...scansOff, scheduled_repository_scan: 'disabled', ...held.aiScan }),
        ),
    ],
    [
      `PATCH ${repo}/code-scanning/ai-scan`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          const taken = Object.entries(body as Record<string, string>).filter(
            ([field]) => !held.keptAiScans?.includes(field),
          );
          held.aiScan = { ...held.aiScan, ...Object.fromEntries(taken) };
          return ok({ ...scansOff, scheduled_repository_scan: 'disabled', ...held.aiScan });
        }),
    ],
    [
      `GET ${org}/code-scanning/ai-scan`,
      ([o = '']) => withOrg(o, (held) => ok({ ...scansOff, ...held.aiScan })),
    ],
    [
      `PATCH ${org}/code-scanning/ai-scan`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          held.aiScan = { ...held.aiScan, ...(body as Record<string, string>) };
          return ok({ ...scansOff, ...held.aiScan });
        }),
    ],
    [
      `GET ${repo}/code-scanning/default-setup`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) =>
          ok({
            state: held.codeScanning ? 'configured' : 'not-configured',
            ...(held.codeScanning ? analyzed(held) : {}),
          }),
        ),
    ],
    [
      `PATCH ${repo}/code-scanning/default-setup`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          const { state: wanted, ...options } = body;
          held.codeScanning = wanted === 'configured';
          if (Object.keys(options).length > 0) {
            held.codeScanningOptions = { ...held.codeScanningOptions, ...options };
            if (options.runner_label === null) delete held.codeScanningOptions.runner_label;
          }
          return ok();
        }),
    ],
    [
      `(GET|PUT) ${repo}/actions/(permissions(?:/[a-z-]+)?|cache/(?:retention|storage)-limit|oidc/customization/sub)`,
      ([method = '', o = '', r = '', path = ''], body) =>
        withRepo(o, r, (held) => actionsSetting(held, method, path, body)),
    ],
    [
      `GET ${repo}/actions/variables`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) => {
          const variables = held.variables ?? [];
          return ok({ total_count: variables.length, variables });
        }),
    ],
    [
      `POST ${repo}/actions/variables`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          const name = String(body.name).toUpperCase();
          const list = (held.variables ??= []);
          if (list.some((entry) => entry.name === name)) {
            return { status: 409, data: { message: 'Already exists' } };
          }
          list.push({ name, value: String(body.value) });
          return { status: 201, data: {} };
        }),
    ],
    [
      `(PATCH|DELETE) ${repo}/actions/variables/([^/]+)`,
      ([method = '', o = '', r = '', name = ''], body) =>
        withRepo(o, r, (held) => {
          const list = held.variables ?? [];
          const at = list.findIndex((entry) => entry.name === name.toUpperCase());
          const found = list[at];
          if (!found) return missing;
          if (method === 'DELETE') list.splice(at, 1);
          else found.value = String(body.value);
          return empty;
        }),
    ],
    [
      `(GET|PUT) ${org}/actions/(permissions(?:/(?!repositories|self-hosted-runners/repositories)[a-z-]+)?|oidc/customization/sub)`,
      ([method = '', o = '', path = ''], body) =>
        withOrg(o, (held) => organizationSetting(held, method, path, body)),
    ],
    [
      `(GET|PUT) ${org}/actions/(permissions|permissions/self-hosted-runners)/repositories`,
      ([method = '', o = '', path = ''], body) =>
        withOrg(o, (held) => {
          const setting = { ...ORGANIZATION_ACTIONS_DEFAULTS[path], ...held.actions?.[path] };
          if (setting.enabled_repositories !== 'selected') {
            return { status: 409, data: { message: 'Conflict' } };
          }
          const at = `${path}/repositories`;
          const stored = (held.actions ??= {});
          if (method === 'GET') return selection(held, o, stored[at]?.ids);
          stored[at] = { ids: body.selected_repository_ids };
          return empty;
        }),
    ],
    [
      `GET ${org}/actions/oidc/customization/properties/repo`,
      ([o = '']) => withOrg(o, (held) => ok(held.oidcProperties ?? [])),
    ],
    [
      `POST ${org}/actions/oidc/customization/properties/repo`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          const added = {
            custom_property_name: String(body.custom_property_name),
            inclusion_source: 'organization',
          };
          (held.oidcProperties ??= []).push(added);
          return { status: 201, data: added };
        }),
    ],
    [
      `DELETE ${org}/actions/oidc/customization/properties/repo/([^/]+)`,
      ([o = '', name = '']) =>
        withOrg(o, (held) => {
          held.oidcProperties = (held.oidcProperties ?? []).filter(
            (property) => property.custom_property_name !== name,
          );
          return empty;
        }),
    ],
    [
      `GET ${org}/actions/runner-groups`,
      ([o = '']) =>
        withOrg(o, (held) => {
          const groups = (held.runnerGroups ?? []).map(({ repositories: _, ...group }) => group);
          return ok({ total_count: groups.length, runner_groups: groups });
        }),
    ],
    [
      `POST ${org}/actions/runner-groups`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          const { selected_repository_ids: repositories, ...settings } = body;
          const group = {
            visibility: 'all',
            allows_public_repositories: false,
            restricted_to_workflows: false,
            selected_workflows: [],
            ...settings,
            id: state.nextId++,
            default: false,
            inherited: false,
            ...(repositories ? { repositories } : {}),
          } as unknown as FakeRunnerGroup;
          (held.runnerGroups ??= []).push(group);
          return { status: 201, data: group };
        }),
    ],
    [
      `(PATCH|DELETE) ${org}/actions/runner-groups/([^/]+)`,
      ([method = '', o = '', id = ''], body) =>
        withOrg(o, (held) => {
          const groups = held.runnerGroups ?? [];
          const at = groups.findIndex((group) => group.id === Number(id));
          const found = groups[at];
          if (!found) return missing;
          if (method === 'DELETE') {
            groups.splice(at, 1);
            return empty;
          }
          Object.assign(found, body);
          return ok(found);
        }),
    ],
    [
      `(GET|PUT) ${org}/actions/runner-groups/([^/]+)/repositories`,
      ([method = '', o = '', id = ''], body) =>
        withOrg(o, (held) => {
          const found = held.runnerGroups?.find((group) => group.id === Number(id));
          if (!found) return missing;
          if (method === 'GET') return selection(held, o, found.repositories);
          found.repositories = body.selected_repository_ids as number[];
          return empty;
        }),
    ],
    [
      `GET ${org}/actions/variables`,
      ([o = '']) =>
        withOrg(o, (held) => {
          const variables = (held.variables ?? []).map(({ repositories: _, ...held }) => held);
          return ok({ total_count: variables.length, variables });
        }),
    ],
    [
      `POST ${org}/actions/variables`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          const list = (held.variables ??= []);
          list.push({
            name: String(body.name).toUpperCase(),
            value: String(body.value),
            visibility: String(body.visibility),
            ...(body.selected_repository_ids
              ? { repositories: body.selected_repository_ids as number[] }
              : {}),
          });
          return { status: 201, data: {} };
        }),
    ],
    [
      `(PATCH|DELETE) ${org}/actions/variables/([^/]+)`,
      ([method = '', o = '', name = ''], body) =>
        withOrg(o, (held) => {
          const list = held.variables ?? [];
          const at = list.findIndex((entry) => entry.name === name.toUpperCase());
          const found = list[at];
          if (!found) return missing;
          if (method === 'DELETE') {
            list.splice(at, 1);
            return empty;
          }
          if (body.value !== undefined) found.value = String(body.value);
          if (body.visibility !== undefined) found.visibility = String(body.visibility);
          if (body.selected_repository_ids) {
            found.repositories = body.selected_repository_ids as number[];
          }
          return empty;
        }),
    ],
    [
      `(GET|PUT) ${org}/actions/variables/([^/]+)/repositories`,
      ([method = '', o = '', name = ''], body) =>
        withOrg(o, (held) => {
          const found = held.variables?.find((entry) => entry.name === name.toUpperCase());
          if (!found) return missing;
          if (found.visibility !== 'selected') {
            return { status: 409, data: { message: 'Conflict' } };
          }
          if (method === 'GET') return selection(held, o, found.repositories);
          found.repositories = body.selected_repository_ids as number[];
          return empty;
        }),
    ],
    ...secretStores.flatMap(([product, member]): Array<[string, Handler]> => [
      [
        `GET ${org}/${product}/secrets`,
        ([o = '']) =>
          withOrg(o, (held) => {
            const secrets = (held[member] ?? []).map(({ name, updated_at, visibility }) => ({
              name,
              updated_at,
              visibility,
            }));
            return ok({ total_count: secrets.length, secrets });
          }),
      ],
      [`GET ${org}/${product}/secrets/public-key`, ([o = '']) => withOrg(o, publicKey)],
      [
        `(PUT|DELETE) ${org}/${product}/secrets/([^/]+)`,
        ([method = '', o = '', name = ''], body) =>
          withOrg(o, (held) => {
            const list = (held[member] ??= []);
            if (
              method === 'PUT' &&
              !['all', 'private', 'selected'].includes(String(body.visibility))
            ) {
              return { status: 422, data: { message: 'visibility is required' } };
            }
            const answer = writtenSecret(list, method, name, body);
            const written = list.find((entry) => entry.name === name.toUpperCase());
            if (method === 'PUT' && written && answer.status < 300) {
              written.visibility = String(body.visibility);
              delete written.repositories;
              if (body.selected_repository_ids) {
                written.repositories = body.selected_repository_ids as number[];
              }
            }
            return answer;
          }),
      ],
      [
        `(GET|PUT) ${org}/${product}/secrets/([^/]+)/repositories`,
        ([method = '', o = '', name = ''], body) =>
          withOrg(o, (held) => {
            const found = held[member]?.find((entry) => entry.name === name.toUpperCase());
            if (!found) return missing;
            if (found.visibility !== 'selected') {
              return { status: 409, data: { message: 'Conflict' } };
            }
            if (method === 'GET') return selection(held, o, found.repositories);
            found.repositories = body.selected_repository_ids as number[];
            return empty;
          }),
      ],
    ]),
    [
      `GET ${org}/dependabot/repository-access`,
      ([o = ''], _body, query) =>
        withOrg(o, (held) => {
          const access = held.dependabotAccess;
          const size = Math.min(Number(query.get('per_page') ?? 30), 100);
          const page = access?.ignoresPage ? 1 : Number(query.get('page') ?? 1);
          const ids = (access?.repositories ?? []).slice((page - 1) * size, page * size);
          const { repositories } = selection(held, o, ids).data as { repositories: unknown[] };
          return ok({
            default_level: access?.default_level ?? null,
            accessible_repositories: repositories,
          });
        }),
    ],
    [
      `PUT ${org}/dependabot/repository-access/default-level`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          (held.dependabotAccess ??= {}).default_level = String(body.default_level);
          return empty;
        }),
    ],
    [
      `PATCH ${org}/dependabot/repository-access`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          const access = (held.dependabotAccess ??= {});
          const removed = body.repository_ids_to_remove as number[];
          /** A public repository is accepted and not kept. */
          const open = new Set(
            Object.entries(held.repos)
              .filter(([, repo]) => (repo.settings.visibility ?? 'public') === 'public')
              .map(([name]) => repositoryId(o, name)),
          );
          access.repositories = [
            ...(access.repositories ?? []).filter((id) => !removed.includes(id)),
            ...(body.repository_ids_to_add as number[]).filter((id) => !open.has(id)),
          ];
          return empty;
        }),
    ],
    ...securityRoutes(),
    [
      `GET ${repo}/pages`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) => (held.pages && !held.pagesHidden ? ok(held.pages) : missing)),
    ],
    [
      `POST ${repo}/pages`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          if (held.pages) return { status: 409, data: { message: 'Pages is already enabled' } };
          held.pages = {
            ...(body as unknown as Pick<FakeSite, 'build_type' | 'source'>),
            cname: null,
            https_enforced: false,
          };
          return { status: 201, data: held.pages };
        }),
    ],
    [
      `PUT ${repo}/pages`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          const site = held.pages;
          if (!site) return missing;
          if (body.https_enforced === true && site.cname) {
            const state = site.https_certificate?.state;
            if (state !== 'approved') {
              return { status: 404, data: { message: 'The certificate does not exist yet' } };
            }
          }
          if (body.cname !== undefined && body.cname !== site.cname) delete site.https_certificate;
          Object.assign(site, body);
          return empty;
        }),
    ],
    [
      `DELETE ${repo}/pages`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) => {
          if (!held.pages) return missing;
          delete held.pages;
          return empty;
        }),
    ],
    ...entryRoutes(`${repo}/autolinks`, 'autolinks', 'key_prefix', (body) => ({
      is_alphanumeric: true,
      ...body,
    })),
    ...entryRoutes(`${repo}/keys`, 'deployKeys', 'key', (body) => ({
      ...body,
      key: String(body.key).split(' ').slice(0, 2).join(' '),
    })),
    ...hookRoutes(repo, 2, ([o = '', r = ''], answer) => withRepo(o, r, (held) => answer(held))),
    ...hookRoutes(org, 1, ([o = ''], answer) => withOrg(o, answer)),
    ...copilotRoutes,
    ...capRoutes,
    ...runnerRoutes(repo, 2, ([o = '', r = ''], answer) => withRepo(o, r, answer)),
    ...runnerRoutes(org, 1, ([o = ''], answer) => withOrg(o, answer)),
    ...limitRoutes(repo, 2, 'repository', ([o = '', r = ''], answer) => withRepo(o, r, answer)),
    ...limitRoutes(org, 1, 'organization', ([o = ''], answer) => withOrg(o, answer)),
    [
      `GET ${org}/installations`,
      ([o = '']) =>
        withOrg(o, (held) => {
          const installations = held.installations ?? [];
          return ok({ total_count: installations.length, installations });
        }),
    ],
    [
      'POST /graphql',
      (_match, body) => {
        const { query, variables } = body as {
          query: string;
          variables: { owner?: string; name?: string; input?: Record<string, unknown> };
        };
        if (query.includes('viewer {')) {
          return state.viewer === undefined
            ? ok({ errors: [{ type: 'FORBIDDEN', message: 'Resource not accessible' }] })
            : ok({ data: { viewer: { login: state.viewer, databaseId: 2 } } });
        }
        if (query.includes('query RepositorySettings')) {
          const login = String(variables.owner);
          const name = String(variables.name);
          const held = repoOf(login, name);
          return ok({
            data: {
              repository: held
                ? {
                    id: `${login}/${name}`,
                    hasSponsorshipsEnabled: false,
                    hasPullRequestsEnabled: true,
                    issueCreationPolicy: 'ALL',
                    pullRequestCreationPolicy: 'ALL',
                    ...held.graphql,
                  }
                : null,
            },
          });
        }
        const { repositoryId, ...input } = variables.input ?? {};
        const [login = '', name = ''] = String(repositoryId).split('/');
        const held = repoOf(login, name);
        if (!query.includes('mutation UpdateRepositorySettings') || !held) return missing;
        const { hasDiscussionsEnabled: discussions, ...fields } = input;
        if (discussions !== undefined) held.settings.has_discussions = discussions;
        held.graphql = { ...held.graphql, ...fields };
        return ok({ data: { updateRepository: { repository: { id: repositoryId } } } });
      },
    ],
    [
      'GET /apps/([^/]+)',
      ([slug = '']) => {
        const id = named(state.apps, slug);
        return id === undefined ? missing : ok({ id, slug });
      },
    ],
    [
      `GET ${repo}/properties/values`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) =>
          ok(
            Object.entries(held.properties).map(([property_name, value]) => ({
              property_name,
              value,
            })),
          ),
        ),
    ],
    [
      `PATCH ${repo}/properties/values`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          values(held.properties, body.properties);
          return empty;
        }),
    ],
    [
      `PATCH ${org}/properties/values`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          for (const name of body.repository_names as string[]) {
            const target = named(held.repos, name);
            if (target) values(target.properties, body.properties);
          }
          return empty;
        }),
    ],
    [
      `GET ${repo}/rulesets`,
      ([o = '', r = ''], _body, query) =>
        withRepo(o, r, (held) => {
          const parents =
            query.get('includes_parents') === 'false' ? [] : (owner(o)?.rulesets ?? []);
          return ok([
            ...held.rulesets.map((entry) => ({ source_type: 'Repository', ...entry })),
            ...parents.map((entry) => ({ source_type: 'Organization', ...entry })),
          ]);
        }),
    ],
    [
      `GET ${repo}/rulesets/(\\d+)`,
      ([o = '', r = '', id = '']) => withRepo(o, r, (held) => byId(held.rulesets, id)),
    ],
    [
      `POST ${repo}/rulesets`,
      ([o = '', r = ''], body) => withRepo(o, r, (held) => stored(held.rulesets, body)),
    ],
    [
      `PUT ${repo}/rulesets/(\\d+)`,
      ([o = '', r = '', id = ''], body) =>
        withRepo(o, r, (held) => stored(held.rulesets, body, id)),
    ],
    [
      `GET ${repo}/actions/policies`,
      ([o = '', r = ''], _body, query) =>
        withRepo(o, r, (held) => {
          const parents =
            query.get('has_parents') === 'false' ? [] : (owner(o)?.actionsPolicies ?? []);
          return policyList([...policiesOf(held), ...parents]);
        }),
    ],
    [
      `GET ${repo}/actions/policies/(\\d+)`,
      ([o = '', r = '', id = '']) => withRepo(o, r, (held) => byId(policiesOf(held), id)),
    ],
    [
      `POST ${repo}/actions/policies`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) =>
          writtenPolicy(policiesOf(held), { source_type: 'Repository', source: `${o}/${r}` }, body),
        ),
    ],
    [
      `PUT ${repo}/actions/policies/(\\d+)`,
      ([o = '', r = '', id = ''], body) =>
        withRepo(o, r, (held) =>
          writtenPolicy(
            policiesOf(held),
            { source_type: 'Repository', source: `${o}/${r}` },
            body,
            id,
          ),
        ),
    ],
    [
      `GET ${org}/actions/policies`,
      ([o = '']) => withOrg(o, (held) => policyList(policiesOf(held))),
    ],
    [
      `GET ${org}/actions/policies/(\\d+)`,
      ([o = '', id = '']) => withOrg(o, (held) => byId(policiesOf(held), id)),
    ],
    [
      `POST ${org}/actions/policies`,
      ([o = ''], body) =>
        withOrg(o, (held) =>
          writtenPolicy(policiesOf(held), { source_type: 'Organization', source: o }, body),
        ),
    ],
    [
      `PUT ${org}/actions/policies/(\\d+)`,
      ([o = '', id = ''], body) =>
        withOrg(o, (held) =>
          writtenPolicy(policiesOf(held), { source_type: 'Organization', source: o }, body, id),
        ),
    ],
    [`GET ${org}/rulesets`, ([o = '']) => withOrg(o, (held) => ok(held.rulesets))],
    [
      `GET ${org}/rulesets/(\\d+)`,
      ([o = '', id = '']) => withOrg(o, (held) => byId(held.rulesets, id)),
    ],
    [`POST ${org}/rulesets`, ([o = ''], body) => withOrg(o, (held) => stored(held.rulesets, body))],
    [
      `PUT ${org}/rulesets/(\\d+)`,
      ([o = '', id = ''], body) => withOrg(o, (held) => stored(held.rulesets, body, id)),
    ],
    [
      `GET ${org}/properties/schema`,
      ([o = '']) =>
        withOrg(o, (held) =>
          ok(
            Object.entries(held.properties).map(([property_name, definition]) => ({
              property_name,
              ...definition,
            })),
          ),
        ),
    ],
    [
      `PUT ${org}/properties/schema/([^/]+)`,
      ([o = '', name = ''], body) =>
        withOrg(o, (held) => {
          held.properties[name] = body;
          return ok();
        }),
    ],
    [
      `DELETE ${org}/properties/schema/([^/]+)`,
      ([o = '', name = '']) =>
        withOrg(o, (held) => {
          delete held.properties[name];
          for (const target of Object.values(held.repos)) delete target.properties[name];
          return empty;
        }),
    ],
    [
      `GET ${org}/teams`,
      ([o = '']) =>
        withOrg(o, (held) => ok(Object.entries(held.teams).map(([slug, t]) => team(slug, t)))),
    ],
    [
      `POST ${org}/teams`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          const slug = slugOf(String(body.name));
          const created: FakeTeam = { id: state.nextId++, name: slug, members: {} };
          teamFields(created, body);
          held.teams[slug] = created;
          return ok(team(slug, created));
        }),
    ],
    [
      `PATCH ${org}/teams/([^/]+)`,
      ([o = '', slug = ''], body) =>
        withOrg(o, (held) => {
          const found = teamOf(held, slug);
          if (!found) return missing;
          teamFields(found, body);
          const renamed = typeof body.name === 'string' ? slugOf(body.name) : slug;
          if (renamed !== slug) {
            drop(held.teams, slug);
            held.teams[renamed] = found;
          }
          return ok(team(renamed, found));
        }),
    ],
    [
      `DELETE ${org}/teams/([^/]+)`,
      ([o = '', slug = '']) =>
        withOrg(o, (held) => {
          for (const name of subtree(held, slug)) {
            drop(held.teams, name);
            for (const target of Object.values(held.repos)) drop(target.teams, name);
            for (const entry of held.roles) entry.teams = without(entry.teams, name);
          }
          return empty;
        }),
    ],
    [
      `DELETE ${org}/teams/([^/]+)/memberships/([^/]+)`,
      ([o = '', slug = '', login = '']) =>
        withOrg(o, (held) => {
          drop(teamOf(held, slug)?.members, login);
          return empty;
        }),
    ],
    [
      `GET ${org}/teams/([^/]+)`,
      ([o = '', slug = '']) =>
        withOrg(o, (held) => {
          const found = teamOf(held, slug);
          return found ? ok(team(slug, found)) : missing;
        }),
    ],
    [
      `GET ${org}/teams/([^/]+)/members`,
      ([o = '', slug = ''], _body, query) =>
        withOrg(o, (held) =>
          ok(
            Object.entries(teamOf(held, slug)?.members ?? {})
              .filter(([, held_role]) => held_role === query.get('role'))
              .map(([login]) => ({ login })),
          ),
        ),
    ],
    [`GET ${org}/teams/([^/]+)/invitations`, () => ok([])],
    [
      `PUT ${org}/teams/([^/]+)/memberships/([^/]+)`,
      ([o = '', slug = '', login = ''], body) =>
        withOrg(o, (held) => {
          const found = teamOf(held, slug);
          if (!found) return missing;
          found.members[login] = String(body.role);
          return ok();
        }),
    ],
    [
      `GET ${org}/organization-roles`,
      ([o = '']) => withOrg(o, (held) => ok({ roles: held.roles })),
    ],
    [
      `GET ${org}/organization-roles/(\\d+)/users`,
      ([o = '', id = '']) => withOrg(o, (held) => ok(roleUsers(held, id))),
    ],
    [
      `GET ${org}/organization-roles/(\\d+)/teams`,
      ([o = '', id = '']) => withOrg(o, (held) => ok(roleTeams(held, id))),
    ],
    [
      `(PUT|DELETE) ${org}/organization-roles/(users|teams)/([^/]+)/(\\d+)`,
      ([method = '', o = '', kind = '', name = '', id = '']) =>
        withOrg(o, (held) => {
          const found = role(held, id);
          if (!found) return missing;
          const key = kind === 'users' ? 'users' : 'teams';
          found[key] = method === 'PUT' ? [...found[key], name] : without(found[key], name);
          return empty;
        }),
    ],
  ];
}

/** What GitHub answers for Actions settings nobody has changed, by path under `actions/`. */
const ACTIONS_DEFAULTS: Readonly<Record<string, Record<string, unknown>>> = {
  permissions: { enabled: true, allowed_actions: 'all', sha_pinning_required: false },
  'permissions/selected-actions': {
    github_owned_allowed: false,
    verified_allowed: false,
    patterns_allowed: [],
  },
  'permissions/workflow': {
    default_workflow_permissions: 'read',
    can_approve_pull_request_reviews: false,
  },
  'permissions/access': { access_level: 'none' },
  'permissions/fork-pr-contributor-approval': { approval_policy: 'first_time_contributors' },
  'permissions/fork-pr-workflows-private-repos': {
    run_workflows_from_fork_pull_requests: false,
    send_write_tokens_to_workflows: false,
    send_secrets_and_variables: false,
    require_approval_for_fork_pr_workflows: false,
  },
  'permissions/artifact-and-log-retention': { days: 90, maximum_allowed_days: 90 },
  'cache/retention-limit': { max_cache_retention_days: 7 },
  'cache/storage-limit': { max_cache_size_gb: 10 },
  'oidc/customization/sub': { use_default: true },
};

/** What GitHub answers for Actions settings of an organization nobody has changed. */
const ORGANIZATION_ACTIONS_DEFAULTS: Readonly<Record<string, Record<string, unknown>>> = {
  ...ACTIONS_DEFAULTS,
  permissions: {
    enabled_repositories: 'all',
    allowed_actions: 'all',
    sha_pinning_required: false,
  },
  'permissions/self-hosted-runners': { enabled_repositories: 'all' },
  'oidc/customization/sub': { include_claim_keys: ['repo', 'context'] },
};

/** One Actions setting of an organization: read, or replaced whole. */
function organizationSetting(
  held: FakeOwner,
  method: string,
  path: string,
  body: Record<string, unknown>,
): Answer {
  const read = (at: string): Record<string, unknown> => ({
    ...ORGANIZATION_ACTIONS_DEFAULTS[at],
    ...held.actions?.[at],
  });
  if (
    path === 'permissions/selected-actions' &&
    read('permissions').allowed_actions !== 'selected'
  ) {
    return { status: 409, data: { message: 'Conflict' } };
  }
  if (method === 'GET') return ok(read(path));
  const stored = (held.actions ??= {});
  stored[path] =
    path === 'permissions/artifact-and-log-retention' ? { ...read(path), ...body } : { ...body };
  return empty;
}

/** One Actions setting: read, or replaced whole. */
function actionsSetting(
  repo: FakeRepository,
  method: string,
  path: string,
  body: Record<string, unknown>,
): Answer {
  const read = (at: string): Record<string, unknown> => ({
    ...ACTIONS_DEFAULTS[at],
    ...repo.actions?.[at],
  });
  const privately = path === 'permissions/access' || path.endsWith('private-repos');
  if (privately && repo.settings.private !== true && repo.settings.visibility !== 'private') {
    return { status: 422, data: { message: 'Only private repositories have this setting' } };
  }
  if (
    path === 'permissions/selected-actions' &&
    read('permissions').allowed_actions !== 'selected'
  ) {
    return { status: 409, data: { message: 'Conflict' } };
  }
  if (method === 'GET') {
    const held = read(path);
    if (path === 'permissions' && held.enabled === false) delete held.allowed_actions;
    return ok(held);
  }
  const kept =
    path === 'permissions/artifact-and-log-retention'
      ? { maximum_allowed_days: read(path).maximum_allowed_days }
      : {};
  if (Number(body.days ?? 0) > Number(kept.maximum_allowed_days ?? Infinity)) {
    return { status: 422, data: { message: 'Validation Failed' } };
  }
  (repo.actions ??= {})[path] = { ...body, ...kept };
  return path === 'oidc/customization/sub' ? { status: 201, data: {} } : empty;
}

/** Whether GitHub would treat two names of environments or labels as one. */
function sameLabel(held: unknown, name: string): boolean {
  return String(held).toLowerCase() === name.toLowerCase();
}

/** The key of a record GitHub would treat as this name. */
/** The names GitHub lists beside one language it was given. */
const LISTED_AS: Readonly<Record<string, readonly string[]>> = {
  'javascript-typescript': ['javascript', 'javascript-typescript', 'typescript'],
};

/** The options of a configured default setup, as GitHub answers them. */
function analyzed({ codeScanningOptions: options, firstAnalysisPending }: FakeRepository): object {
  if (firstAnalysisPending) return { ...options, languages: [], updated_at: null };
  const languages = options?.languages as string[] | undefined;
  return languages
    ? { ...options, languages: languages.flatMap((name) => LISTED_AS[name] ?? [name]) }
    : { ...options };
}

function keyOf(record: Record<string, unknown> | undefined, name: string): string | undefined {
  return Object.keys(record ?? {}).find((key) => key.toLowerCase() === name.toLowerCase());
}

function named<T>(record: Record<string, T> | undefined, name: string): T | undefined {
  const key = keyOf(record, name);
  return key === undefined ? undefined : record?.[key];
}

/** The usual and the largest page of each listing that answers inside an object. */
const PAGE_SIZES: Readonly<Record<string, readonly [number, number]>> = {
  environments: [30, 100],
  repositories: [30, 100],
  variables: [10, 30],
  secrets: [30, 100],
  branch_policies: [30, 100],
  runner_groups: [30, 100],
  installations: [30, 100],
  available_custom_deployment_protection_rule_integrations: [30, 100],
};

/** One page of a listing, with the `Link` header GitHub sends while more remain. */
function paged(answer: Answer, url: URL): { data: unknown; link?: string } {
  const data = answer.data as Record<string, unknown> | unknown[] | undefined;
  const field =
    Object.keys(PAGE_SIZES).find((key) => !Array.isArray(data) && Array.isArray(data?.[key])) ??
    'environments';
  const list = Array.isArray(data) ? data : (data?.[field] as unknown[] | undefined);
  if (answer.status !== 200 || !list) return { data };

  const [usual, most] = PAGE_SIZES[field] ?? [30, 100];
  const size = Math.min(Number(url.searchParams.get('per_page') ?? usual), most);
  const page = Number(url.searchParams.get('page') ?? 1);
  const slice = list.slice((page - 1) * size, page * size);
  const next = new URL(url);
  next.searchParams.set('page', String(page + 1));
  return {
    data: Array.isArray(data) ? slice : { ...data, [field]: slice },
    ...(page * size < list.length ? { link: `<${next.href}>; rel="next"` } : {}),
  };
}

/**
 * The teams GitHub lists on a repository: those with a grant, and those an
 * organization role reaches. A team with both is listed once, as the role only
 * when the role gives the higher built-in level.
 */
function teamsWithAccess(
  organization: FakeOwner | undefined,
  repository: FakeRepository,
): Array<{ slug: string; permission: string; source: 'direct' | 'organization' }> {
  const ranked = ['pull', 'triage', 'push', 'maintain', 'admin'];
  const spelled = (level: string): string =>
    level === 'read' ? 'pull' : level === 'write' ? 'push' : level;
  const listed = new Map<string, { permission: string; source: 'direct' | 'organization' }>(
    Object.entries(repository.teams ?? {}).map(([slug, permission]) => [
      slug,
      { permission, source: 'direct' },
    ]),
  );
  for (const role of organization?.roles ?? []) {
    if (role.base_role === undefined) continue;
    const permission = spelled(role.base_role);
    for (const slug of role.teams) {
      const held = listed.get(slug);
      const rank = held === undefined ? -1 : ranked.indexOf(spelled(held.permission));
      if (held === undefined || (rank >= 0 && ranked.indexOf(permission) > rank)) {
        listed.set(slug, { permission, source: 'organization' });
      }
    }
  }
  return [...listed].map(([slug, entry]) => ({ slug, ...entry }));
}

/**
 * A `fetch` answering from `state`, which it changes. `unserved` answers a read
 * of a route the fake does not know, for a caller that reads more than octoform
 * does; without it such a request ends the process. Unless requests are held, a
 * write changes `state` before the call returns its promise.
 */
export function serve(state: FakeState, unserved?: Answer): typeof fetch {
  const table = routes(state).map(
    ([route, handler]) => [new RegExp(`^${route}$`), handler] as const,
  );

  const open = new Map<string, number>();
  const hold = async (path: string): Promise<void> => {
    const name = /^\/repos\/([^/]+\/[^/]+)/.exec(path)?.[1];
    if (name === undefined) return;
    open.set(name, (open.get(name) ?? 0) + 1);
    const requests = [...open.values()].reduce((sum, count) => sum + count, 0);
    state.mostRequestsAtOnce = Math.max(state.mostRequestsAtOnce ?? 0, requests);
    state.mostRepositoriesAtOnce = Math.max(state.mostRepositoriesAtOnce ?? 0, open.size);
    await new Promise((resolve) => setImmediate(resolve));
    const left = (open.get(name) ?? 1) - 1;
    if (left === 0) open.delete(name);
    else open.set(name, left);
  };

  return async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const path = decodeURIComponent(url.pathname);
    const body =
      typeof init?.body === 'string' && init.body !== ''
        ? (JSON.parse(init.body) as object)
        : undefined;
    state.requests.push({
      method,
      path,
      ...(url.search === '' ? {} : { query: url.search }),
      ...(body === undefined ? {} : { body }),
    });
    const authorization = new Headers(init?.headers).get('authorization');
    if (authorization !== null) (state.authorizations ??= []).push(authorization);
    if (!state.savesOnExitOnly) save(state);
    if (state.holdRepositoryRequests) await hold(path);

    const line = `${method} ${path}`;
    const spent = state.spentLimit;
    if (spent && state.requests.length > spent.after) {
      return new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
        status: spent.status,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'x-ratelimit-remaining': '0',
          'x-ratelimit-reset': String(spent.reset),
        },
      });
    }

    const revoked = state.revoked;
    if (
      revoked &&
      state.requests.length > revoked.after &&
      authorization?.endsWith(` ${revoked.token}`)
    ) {
      return new Response(JSON.stringify({ message: 'Bad credentials' }), {
        status: 401,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    let answer: Answer | undefined;
    const failure = state.failures[line];
    if (failure === 0) throw new TypeError(state.messages?.[line] ?? 'fetch failed');
    if (failure !== undefined) {
      answer = {
        status: failure,
        data: {
          message: state.messages?.[line] ?? `forced ${failure}`,
          ...(state.errors?.[line] ? { errors: state.errors[line] } : {}),
        },
      };
    } else {
      for (const [pattern, handler] of table) {
        const match = pattern.exec(line);
        if (!match) continue;
        answer = handler(match.slice(1), { ...body }, url.searchParams);
        break;
      }
    }

    if (!answer && method === 'GET') answer = unserved;
    if (!answer) {
      process.stderr.write(`fake GitHub: unexpected route ${line}\n`);
      process.exit(UNEXPECTED_ROUTE);
    }

    const lost = state.lostAnswers?.indexOf(line) ?? -1;
    if (lost >= 0) {
      state.lostAnswers?.splice(lost, 1);
      save(state);
      throw new TypeError('fetch failed');
    }

    const { data, link } = paged(answer, url);

    const sent = state.emptyAnswers?.includes(line) ? '' : (answer.text ?? JSON.stringify(data));
    const response = new Response(answer.status === 204 ? null : sent, {
      status: answer.status,
      headers: {
        ...(answer.status === 204 ? {} : { 'content-type': 'application/json; charset=utf-8' }),
        ...(link === undefined ? {} : { link }),
        ...(state.noScopes
          ? {}
          : { 'x-oauth-scopes': state.scopes ?? 'repo, admin:org, read:org' }),
        ...(state.rateLimit === undefined
          ? {}
          : {
              'x-ratelimit-remaining': String(state.rateLimit.remaining),
              'x-ratelimit-limit': String(state.rateLimit.limit),
              'x-ratelimit-reset': String(state.rateLimit.reset),
            }),
      },
    });
    return Object.defineProperty(response, 'url', { value: url.href });
  };
}

/** Put the clock of the process ahead, for what expires. */
function moveClock(minutes: number): void {
  const now = Date.now;
  Date.now = () => now() + minutes * 60_000;
}

/**
 * Fire every timer at once, so that the waits before a request is sent again
 * cost an end-to-end run no time.
 */
function skipWaits(): void {
  const timer = globalThis.setTimeout;
  globalThis.setTimeout = ((callback: () => void) => timer(callback, 0)) as typeof setTimeout;
}

/** What this process last wrote, or first read, of the state file. */
let written = '';

/** Write the state where the test that started the process reads it. */
function save(state: FakeState): void {
  if (!statePath) return;
  written = JSON.stringify(state);
  writeFileSync(statePath, written, 'utf8');
}

/** Take in what a test changed in the state file while the process was running. */
function reload(state: FakeState): void {
  const held = readFileSync(statePath as string, 'utf8');
  if (held === written) return;
  written = held;
  Object.assign(state, JSON.parse(held) as FakeState);
}

const statePath = process.env.FAKE_GITHUB_STATE;
if (statePath) {
  skipWaits();
  written = readFileSync(statePath, 'utf8');
  const state = JSON.parse(written) as FakeState;
  moveClock(state.minutesLater ?? 0);
  const served = serve(state);
  globalThis.fetch = (async (...request: Parameters<typeof fetch>) => {
    reload(state);
    return await served(...request);
  }) as typeof fetch;
  process.on('exit', () => save(state));
}
