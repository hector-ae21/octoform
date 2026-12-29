---
title: Library API
description: Every function, class and constant that the Octoform package exports, to load a configuration, plan and apply from your own program.
---

The package `@hector21/octoform` is also a library. It does what the command line does from your own program: load a configuration, read GitHub, plan and apply.

```console
npm install --save-exact @hector21/octoform@1.6.1
```

It needs Node.js 22 or newer and is an ES module: use `import`. `require()` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`. The type declarations are included.

This page lists every function, class and constant that the package exports. It exports many more types than it describes here: the [TypeDoc JSON reference](https://github.com/hector-ae21/octoform/releases/download/v1.6.1/api.json) of the release lists all of them. The [entry point](https://github.com/hector-ae21/octoform/blob/v1.4.0/src/index.ts) is the source of the list.

## Examples

The three examples use this configuration:

```yaml title="octoform.yml"
version: 1
owners:
  acme:
    defaults:
      features:
        wiki: false
    types:
      library:
        features:
          projects: false
    repos:
      web:
        type: library
```

### Load a configuration

This reads files only. It needs no token.

```js title="load.mjs"
import { ConfigError, loadConfig, resolvePolicy } from '@hector21/octoform';

try {
  const config = loadConfig('octoform.yml');
  const [acme] = config.owners;
  const web = {
    name: 'web',
    visibility: 'private',
    archived: false,
    default_branch: 'main',
    description: null,
    homepage: null,
    topics: [],
  };
  console.log(config.version, acme.owner);
  console.log(resolvePolicy(acme, web).features);
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(`${error.code}: ${error.message}`);
  process.exitCode = 2;
}
```

```text
1 acme
{ wiki: false, projects: false }
```

### Plan

It takes the token from `GITHUB_TOKEN` or `GH_TOKEN` and only reads.

```js title="plan.mjs"
import {
  createClient,
  formatChange,
  groupByRepo,
  loadConfig,
  plan,
  requireScopes,
  summarizePlan,
} from '@hector21/octoform';

const client = createClient();
await requireScopes(client, ['repo', 'admin:org']);

for (const owner of loadConfig('octoform.yml').owners) {
  const result = await plan(client, owner, undefined, { quiet: true });
  for (const [repository, changes] of groupByRepo(result.changes)) {
    console.log(repository);
    for (const change of changes) console.log(`  ${formatChange(change)}`);
  }
  console.log(summarizePlan(result));
}
```

For an organization with the repositories `api` and `web`, both with the wiki and projects turned on, it prints:

```text
api
  features.wiki: true -> false
web
  features.wiki: true -> false
  features.projects: true -> false
{
  scanned: 2,
  changed: 2,
  blocked: 0,
  blockedRepositories: 0,
  failed: 0,
  unchanged: 0
}
```

### Save a plan and apply it

`savePlan` and `applySavedPlan` are available since `1.3.0`. The second one here writes to GitHub.

```js title="saved.mjs"
import { applySavedPlan, createClient, savePlan } from '@hector21/octoform';

const client = createClient();
const { owners } = await savePlan(client, 'octoform.yml', 'plan.json', { expiryMinutes: 30 });
for (const { owner, plan } of owners) console.log(owner, plan.changes.length, plan.blocked.length);

const run = await applySavedPlan(client, 'plan.json', { yes: true });
if (run.error) console.error(run.error.code, run.error.message);
console.log(run.status);
for (const { owner, result } of run.owners) {
  console.log(owner, result.outcomes.map(({ key, outcome }) => `${key}: ${outcome}`));
}
```

```text
acme 3 0
0
acme [
  'features.wiki: applied',
  'features.wiki: applied',
  'features.projects: applied'
]
```

## Conventions

- `client` is what [`createClient`](#createclient) returns, and `scope` is one entry of the `owners` of a [loaded configuration](#loadconfig).
- Functions that resolve to a `number` give the [exit status](../commands/execution-contract.md#exit-codes) the command would end with. [`audit`](#audit) is the exception.
- Functions that print write to standard output, and those that ask read the answer from standard input. Pass `yes` to write without being asked. A question that gets no answer is declined.
- No function checks the token scopes, except [`savePlan`](#saveplan) and [`applySavedPlan`](#applysavedplan). Call [`requireScopes`](#requirescopes) first.

## Configuration

### loadConfig

```ts
function loadConfig(path: string): ResolvedConfig;

function loadConfigWithSources(path: string): {
  config: ResolvedConfig;
  sourceDigests: Record<string, string>;
  singleOwnerForm: boolean;
  warnings: Problem[];
};

interface ResolvedConfig {
  version: 1;
  owners: OwnerScope[];
}

interface OwnerScope {
  owner: string;
  organization?: OrganizationPolicy;
  classify?: ClassifyConfig;
  audit?: AuditConfig;
  defaults?: PolicySet;
  types?: Record<string, PolicySet>;
  repos?: Record<string, RepoEntry>;
  exclude?: ExcludeConfig;
}
```

Both read the file and everything it imports, check them and give one scope for each account, whichever [shape](../configuration/index.md) the file has. They are synchronous and contact nothing. They throw [`ConfigError`](#errors).

`loadConfigWithSources` adds the SHA-256 of every file read, by absolute path, whether the file uses the single `owner` form, and the warnings of the YAML parser.

### resolvePolicy

```ts
function selectOwners(config: ResolvedConfig, logins: readonly string[]): OwnerScope[];
function resolvePolicy(scope: OwnerScope, repo: RepoState): PolicySet;
function repoType(scope: OwnerScope, repo: RepoState): string | undefined;
function isExcluded(scope: OwnerScope, name: string): boolean;
function isManaged<T>(value: T | null | undefined): value is T;
function notApplicable(scope: OwnerScope, kind: OwnerKind): NotApplicable[];
function describeNotApplicable(finding: NotApplicable, kind: OwnerKind): string;
```

| Name | What it does |
| --- | --- |
| `selectOwners` | The declared accounts with those logins, or all of them for an empty list. Throws `ConfigError` for a login that is not declared. |
| `resolvePolicy` | The policy of one repository: `defaults`, then its type, then `repos.<name>`. |
| `repoType` | The type the configuration declares for the repository, or else `repo.type`. |
| `isExcluded` | Whether `exclude.repos` names the repository. |
| `isManaged` | Whether a declared value is neither absent nor `null`, which cancels it. |
| `notApplicable` | The [declarations that do not apply](../commands/inspect.md#declarations-that-do-not-apply) to that kind of account. |
| `describeNotApplicable` | One of those findings as a sentence. |

### validateConfig

```ts
function validateConfig(path: string): number;
function migrateConfig(path: string, options?: { write?: boolean }): number;
function migrateToMultiOwner(raw: string, sourcePath: string): { yaml: string; owner: string };
function inspectConfig(scopes: OwnerScope[]): { owner: string; resolved: OwnerScope }[];
function initConfig(client: Octokit, options: InitOptions): Promise<InitResult>;

interface InitOptions {
  owner: string;
  path: string;
  repos?: readonly string[];
  include?: readonly ('labels' | 'milestones')[];
}

interface InitResult {
  owner: string;
  path: string;
  repositories: string[];
  organization: boolean;
  archived: string[];
  unread: InitUnread[];
  omitted: InitOmission[];
}
```

| Name | What it does |
| --- | --- |
| `validateConfig` | What [`config validate`](../commands/config.md) does: prints what the file declares and returns `0`. |
| `migrateConfig` | What [`config migrate`](../commands/config.md) does: prints the migrated files and writes them only with `write`. |
| `migrateToMultiOwner` | Turns the content of one single-owner file into the multi-owner form, without touching the disk. |
| `inspectConfig` | The resolved policy of each scope, as [`inspect config`](../commands/inspect.md) prints it. Offline. |
| `initConfig` | What [`init`](../commands/init.md) does, since `1.1.0`. It only reads GitHub and writes `path`, which must not exist. It throws `ConfigError` or `GeneratedPlanError`, and also fails when a rate limit or a refused token stops a read. |

### sourceDigest

```ts
function sourceDigest(raw: string): string;
function structuralDigest(value: unknown): string;

const CONFIG_VERSION: 1;
const UNREADABLE: unique symbol;
```

| Name | What it does |
| --- | --- |
| `sourceDigest` | SHA-256, in hexadecimal, of the content of a file. |
| `structuralDigest` | SHA-256 of a value written as JSON with its keys sorted, so that their order does not change it. |
| `CONFIG_VERSION` | The only `version` a configuration can declare. |
| `UNREADABLE` | Stands for a value that could not be read. It is not the same as `null`, which means unset. |

## Client

### createClient

```ts
function createClient(token?: string | (() => string | undefined), options?: ClientOptions): Octokit;

interface ClientOptions {
  announce?: (message: string) => void;
}

const REST_API_VERSION: '2026-03-10';
```

An [Octokit](https://github.com/octokit/rest.js) client. Without a token it takes `GITHUB_TOKEN`, then `GH_TOKEN`, and throws [`AuthError`](#errors) when there is none or it cannot be one.

It sends `REST_API_VERSION` with every REST request, waits out short rate limits and sends a failed read again. A write that may have been made is never sent twice. `announce` receives its notices, such as a wait. Since `1.3.1` it refuses a request whose path would [resolve to another](../configuration/index.md#names-and-paths).

Use this client with the other functions: a client you build yourself has none of this.

### requireScopes

```ts
function requireScopes(client: Octokit, needed: string[]): Promise<RateLimitStatus>;
function rateLimitWarning(status: RateLimitStatus): string | undefined;
function authenticatedLogin(client: Octokit): Promise<string | undefined>;

interface RateLimitStatus {
  remaining?: number;
  limit?: number;
  reset?: number;
}
```

| Name | What it does |
| --- | --- |
| `requireScopes` | Throws `AuthError` when a classic token lacks one of the scopes. A token without classic scopes passes. It returns the request budget left. |
| `rateLimitWarning` | A line of warning when 10% of the budget or less is left. |
| `authenticatedLogin` | The login of the user, or of the bot of an app installation. |

## Reading GitHub

### listRepos

```ts
function discoverOwner(client: Octokit, owner: string): Promise<{ login: string; kind: OwnerKind; id: number }>;
function detectOwnerKind(client: Octokit, owner: string): Promise<OwnerKind>;
function listRepos(client: Octokit, owner: string, kind: OwnerKind): Promise<RepoState[]>;
function getRepoDetail(client: Octokit, owner: string, base: RepoState, policy?: PolicySet): Promise<RepoDetail>;
function readRepoFile(client: Octokit, owner: string, repo: string, path: string): Promise<string | null>;
function readPropertyValues(client: Octokit, org: string, property: string): Promise<Map<string, string> | undefined>;
function getOrganizationDetail(client: Octokit, owner: string, onError?: OnReadError): Promise<Record<string, SettingValue> | undefined>;
function readTeams(client: Octokit, org: string, onError?: OnReadError): Promise<Record<string, ExistingTeam> | undefined>;
function readOrganizationPeople(client: Octokit, org: string): Promise<OrganizationPeople>;

type OwnerKind = 'org' | 'user';

interface RepoState {
  name: string;
  visibility: 'public' | 'private' | 'internal';
  archived: boolean;
  default_branch: string;
  description: string | null;
  homepage: string | null;
  topics: string[];
  has_pages?: boolean;
  type?: string;
}
```

| Name | What it does |
| --- | --- |
| `discoverOwner` | Whether a login is an organization or a personal account, and its numeric id. Asked once for each client. |
| `detectOwnerKind` | The kind alone. |
| `listRepos` | The repositories of the account. It throws when the listing is refused. |
| `getRepoDetail` | What a plan compares for one repository. Give the policy, so that what it declares is read. |
| `readRepoFile` | The text of a file, or `null` when it does not exist. It throws on any other failure. |
| `readPropertyValues` | One custom property for every repository of an organization. `undefined` when the values cannot be read. |
| `getOrganizationDetail` | The settings of the organization. `undefined` on failure, which `onError` receives. |
| `readTeams` | The teams the token can see, by slug. `undefined` on failure. |
| `readOrganizationPeople` | Owners, members, outside collaborators and invitations. It throws on failure. |

### detectRulesetCapability

```ts
function detectRulesetCapability(client: Octokit, owner: string, repo: string, defaultBranch: string): Promise<CapabilityResult>;
function capability(status: CapabilityStatus, reason: string, source: CapabilitySource): CapabilityResult;

interface CapabilityResult {
  status: CapabilityStatus;
  reason: string;
  source: CapabilitySource;
  observedAt: string;
}

type CapabilityStatus =
  'supported' | 'unsupported' | 'forbidden' | 'unknown' | 'not-applicable' | 'temporarily-unavailable';
type CapabilitySource = 'endpoint' | 'permission' | 'owner-kind' | 'resource-state';
```

| Name | What it does |
| --- | --- |
| `detectRulesetCapability` | Whether the account and the token can manage rulesets on a private repository. |
| `capability` | Builds a `CapabilityResult` stamped with the current time. |

## Planning

<a id="plan_1"></a>
### plan

```ts
function plan(client: Octokit, scope: OwnerScope, only?: PlanSelector, opts?: { quiet?: boolean }): Promise<PlanResult>;
function summarizePlan(result: PlanResult): PlanSummary;

interface PlanSelector {
  repo?: string;
  type?: string;
  repos?: readonly string[];
  organization?: boolean;
  concurrency?: number;
}

interface PlanResult {
  changes: Change[];
  blocked: Change[];
  errors: { repo: string; message: string }[];
  scanned: number;
  skipped?: { repo: string; reason: 'archived' }[];
}

interface PlanSummary {
  scanned: number;
  changed: number;
  blocked: number;
  blockedRepositories: number;
  skipped?: number;
  failed: number;
  unchanged: number;
}

interface Change {
  id: string;
  owner: string;
  repo?: string;
  key: string;
  operation: 'create' | 'update' | 'attach' | 'detach' | 'delete';
  risk: 'normal' | 'sensitive' | 'destructive' | 'cost';
  prerequisites: string[];
  from: unknown;
  to: unknown;
  valueFrom?: string;
  blocked?: string;
  blockedCode?: BlockedCode;
  warning?: string;
  warningCode?: WarningCode;
  payload?: unknown;
}
```

`plan` compares one account with its policy and only reads. It prints the report of the command unless `quiet` is set. A repository that cannot be read is in `errors`. The organization is compared when the run is not narrowed by `repo`, `type` or `repos`, or when `organization` is `true`. A change without `repo` belongs to the account.

`concurrency` is the number of repositories read at once, 4 by default. Since `1.3.2`, `plan` throws [`ConfigError`](#errors) for one that is not a positive integer, before anything is asked of GitHub.

### planRepo

```ts
function planRepo(owner: string, repo: RepoDetail, policy: PolicySet, options: PlanOptions): Change[];
function planOrganization(
  owner: string,
  ownerKind: OwnerKind,
  observed: OrganizationState | undefined,
  policy: OrganizationPolicy | undefined,
  actor?: string,
): Change[];

interface PlanOptions {
  rulesetCapability: CapabilityResult;
  ownerKind: OwnerKind;
  actor?: string;
}
```

The comparisons behind `plan`. They send no request. `repo` is what [`getRepoDetail`](#listrepos) returned. You assemble the `observed` state of an organization yourself; `plan` does it for you. Give `actor`, the authenticated login, so that no change takes access away from it.

### formatChange

```ts
function formatChange(change: Change): string;
function groupByRepo(changes: Change[]): [string, Change[]][];
function printable(value: string): string;
function classifyRepo(rules: ClassifyRule[], facts: RepoFacts): string | typeof UNREADABLE | undefined;
function pathsUsedBy(rules: ClassifyRule[]): string[];

interface RepoFacts {
  visibility: string;
  files: Record<string, string | null | typeof UNREADABLE>;
}
```

| Name | What it does |
| --- | --- |
| `formatChange` | A change as one line, `key: from -> to`, with why it is blocked or what it warns about. |
| `groupByRepo` | The changes by repository, sorted by name. Those of the account have a heading of their own. |
| `printable` | A value with its control characters escaped, safe for a terminal. |
| `classifyRepo` | The type of the first rule that matches. `UNREADABLE` when a rule needs a file that could not be read. |
| `pathsUsedBy` | The files the rules need. |

## Writing

> [!WARNING]
> The functions of this section can change GitHub, except `audit`.

### apply

```ts
function apply(client: Octokit, scope: OwnerScope, options?: ApplyOptions): Promise<ApplyRunResult>;
function summarizeApply(results: AppliedChange[], blockedCount: number): ApplySummary;

interface ApplyOptions {
  repo?: string;
  type?: string;
  yes?: boolean;
  allowDestructive?: boolean;
  concurrency?: number;
}

interface ApplyRunResult {
  status: number;
  summary: ApplySummary;
  outcomes: AppliedChange[];
  blocked: Change[];
  errors: PlanError[];
  skipped: SkippedRepository[];
  declined?: string;
  refused?: string;
}

interface AppliedChange extends Change {
  outcome: 'applied' | 'failed' | 'blocked';
  error?: string;
}

interface ApplySummary {
  applied: number;
  failed: number;
  blocked: number;
  unread?: number;
  skipped?: number;
}
```

What [`apply`](../commands/apply.md) does for one account: it plans, prints the changes, asks and writes. With `yes` it does not ask. [Destructive changes](../commands/apply.md#destructive-changes) then need `allowDestructive`, or nothing is applied and `refused` says why. `summarizeApply` counts the outcomes.

Since `1.3.2`, `apply` throws [`ConfigError`](#errors) for a `concurrency` that is not a positive integer, before anything is asked of GitHub.

### applyRepoChanges

```ts
function applyRepoChanges(client: Octokit, owner: string, repo: string, planned: Change[]): Promise<AppliedChange[]>;
function applyOrganizationChanges(client: Octokit, owner: string, planned: Change[]): Promise<AppliedChange[]>;
function applyPropertyValues(client: Octokit, owner: string, planned: Change[]): Promise<AppliedChange[]>;
```

The writes behind `apply`, for changes that a plan returned. A blocked change is not sent. `applyPropertyValues` takes only the changes whose key starts with `properties.`.

They ask nothing and do not check the risk: a destructive change is applied. Review the changes before you pass them.

### audit

```ts
function audit(client: Octokit, scope: OwnerScope): Promise<number>;
function classify(client: Octokit, scope: OwnerScope, options?: { apply?: boolean; yes?: boolean }): Promise<number>;
function propertiesSync(client: Octokit, scope: OwnerScope, options?: { yes?: boolean }): Promise<number>;
```

| Name | What it does |
| --- | --- |
| `audit` | What [`audit`](../commands/audit.md) does. It only reads. It returns the number of findings, plus one when the recorded types could not be checked. |
| `classify` | What [`classify`](../commands/classify.md) does. It writes only with `apply`. |
| `propertiesSync` | What [`properties sync`](../commands/properties-sync.md) does. |

### edit

```ts
function edit(
  client: Octokit,
  configPath: string,
  owner: string,
  request: EditRequest,
  options?: EditOptions,
): Promise<EditRunResult>;

interface EditRequest {
  readonly action: 'set' | 'unset';
  readonly key: string;
  readonly repo?: string;
  readonly value?: unknown;
}

interface EditOptions {
  readonly yes?: boolean;
  readonly allowDestructive?: boolean;
  readonly yamlSync?: boolean;
}

interface EditRunResult {
  readonly status: number;
  readonly result: EditOutput;
  readonly error?: Problem;
  readonly warning?: Problem;
}
```

What [`edit set` and `edit unset`](../commands/edit.md) do: it writes the configuration file, then applies the changes that the edit causes. `yamlSync: false` is `--no-yaml-sync`. It throws `ConfigError` when the request or the edited configuration is invalid.

## Saved plans

### savePlan

```ts
function savePlan(client: Octokit, configPath: string, path: string, options?: SavePlanOptions): Promise<SavedPlan>;

interface SavePlanOptions {
  owners?: readonly string[];
  repo?: string;
  type?: string;
  expiryMinutes?: number;
  concurrency?: number;
}

interface SavedPlan {
  artifact: PlanArtifact;
  owners: { owner: string; plan: PlanResult }[];
}
```

Since `1.3.0`, what [`plan --out`](../commands/plan.md#saving-a-plan) does. It prints nothing and changes nothing on GitHub. The plan lasts 60 minutes unless `expiryMinutes` says otherwise. It throws `ConfigError` for a configuration, selection or path that is refused, `AuthError` for a missing scope, and writes no file when an account cannot be planned. Since `1.3.2` it also throws `ConfigError` for a `concurrency` that is not a positive integer, before anything is asked of GitHub.

### applySavedPlan

```ts
function applySavedPlan(client: Octokit, planFile: string, options: ApplySavedPlanOptions): Promise<ApplySavedPlanResult>;

interface ApplySavedPlanOptions {
  yes: boolean;
  allowDestructive?: boolean;
  concurrency?: number;
  configPath?: string;
  io?: Io;
}

interface ApplySavedPlanResult {
  status: number;
  owners: { owner: string; exitCode?: number; result?: ApplyOutput; error?: Problem; warnings?: Problem[] }[];
  error?: Problem;
}

interface Io {
  say: (line: string) => void;
  asks: NodeJS.WritableStream;
}
```

Since `1.3.0`, what [`apply --plan`](../commands/apply.md) does, with the same checks. It prints only through `io`, and without `yes` or `io` it applies nothing. `configPath` refuses a plan made with another configuration file.

A refused plan is in `error`, or in the `error` of an account. It throws `ConfigError` when the file is not a saved plan and `AuthError` for a missing scope. Since `1.3.2` it also throws `ConfigError` for a `concurrency` that is not a positive integer, before anything is asked of GitHub.

### buildPlanArtifact

```ts
function buildPlanArtifact(
  actor: string | undefined,
  configPath: string,
  sourceDigests: Record<string, string>,
  selectedOwners: OwnerScope[],
  results: ReadonlyMap<string, PlanResult>,
  ownerIds: ReadonlyMap<string, number>,
  octoformVersion: string,
  expiryMinutes?: number,
): PlanArtifact;
function readPlanArtifact(path: string): PlanArtifact;
function verifyPlanArtifact(artifact: PlanArtifact, observed: PlanIdentity): PlanVerification;

const DEFAULT_PLAN_EXPIRY_MINUTES: 60;

interface PlanArtifact {
  schemaVersion: 1;
  octoformVersion: string;
  actor: string;
  observedAt: string;
  expiresAt: string;
  configPath: string;
  configDigest: string;
  sourceDigests: Record<string, string>;
  owners: { login: string; id: number; changes: Change[]; blocked: Change[] }[];
}

interface PlanIdentity {
  actor: string | undefined;
  ownerIds: ReadonlyMap<string, number>;
  octoformVersion?: string;
}

type PlanVerification = { valid: true } | { valid: false; reason: PlanRejectionReason; detail: string };

type PlanRejectionReason =
  | 'unsupported-schema-version'
  | 'octoform-version-mismatch'
  | 'expired'
  | 'actor-mismatch'
  | 'owner-identity-mismatch'
  | 'config-digest-mismatch'
  | 'source-digest-mismatch';
```

| Name | What it does |
| --- | --- |
| `buildPlanArtifact` | The content of a saved plan, from results you already have. Both maps are keyed by login. It writes nothing and throws `ConfigError` without an `actor`. |
| `readPlanArtifact` | Reads a saved plan. Throws `ConfigError` when the file is not one. |
| `verifyPlanArtifact` | Checks the version, expiry, actor, account ids and configuration files of a plan. It does not compare with GitHub, which `applySavedPlan` does. |

## Members

### inviteMember

```ts
function inviteMember(client: Octokit, scope: OwnerScope, login: string, options?: MembershipOptions): Promise<number>;
function removeMember(client: Octokit, scope: OwnerScope, login: string, options?: MembershipOptions): Promise<number>;
function convertMember(client: Octokit, scope: OwnerScope, login: string, options?: MembershipOptions): Promise<number>;
function withdrawInvitation(client: Octokit, scope: OwnerScope, login: string, options?: MembershipOptions): Promise<number>;

interface MembershipOptions {
  yes?: boolean;
  allowDestructive?: boolean;
  actor?: string;
  role?: string;
}

const INVITATION_ROLES: readonly ['admin', 'direct_member', 'billing_manager'];
```

What the [`members` commands](../commands/members.md) do. Each acts on one person and asks first. `role` applies to an invitation and defaults to `direct_member`. With `yes`, `removeMember` and `convertMember` also need `allowDestructive`.

Give `actor`, from [`authenticatedLogin`](#requirescopes): without it, no organization owner is removed or converted.

## Operations

### dispatchWorkflow

```ts
function dispatchWorkflow(client: Octokit, scope: OwnerScope, repo: string, workflow: string, options?: DispatchOptions): Promise<number>;
function enableWorkflow(client: Octokit, scope: OwnerScope, repo: string, workflow: string, options?: OperationOptions): Promise<number>;
function disableWorkflow(client: Octokit, scope: OwnerScope, repo: string, workflow: string, options?: OperationOptions): Promise<number>;
function cancelRun(client: Octokit, scope: OwnerScope, repo: string, run: number, options?: OperationOptions): Promise<number>;
function rerunRun(client: Octokit, scope: OwnerScope, repo: string, run: number, options?: RerunOptions): Promise<number>;
function listRunners(client: Octokit, scope: OwnerScope, options?: CollectionOptions): Promise<number>;
function removeRunner(client: Octokit, scope: OwnerScope, runner: string, options?: RunnerRemovalOptions): Promise<number>;
function listDeliveries(client: Octokit, scope: OwnerScope, url: string, options?: CollectionOptions): Promise<number>;
function redeliverWebhook(client: Octokit, scope: OwnerScope, url: string, delivery: string, options?: RedeliveryOptions): Promise<number>;
function showInteractionLimit(client: Octokit, scope: OwnerScope, options?: CollectionOptions): Promise<number>;
function limitInteractions(client: Octokit, scope: OwnerScope, requested: InteractionRequest, options?: InteractionOptions): Promise<number>;
function clearInteractionLimit(client: Octokit, scope: OwnerScope, options?: InteractionOptions): Promise<number>;

interface OperationOptions { yes?: boolean }
interface DispatchOptions extends OperationOptions { ref?: string; inputs?: Record<string, string> }
interface RerunOptions extends OperationOptions { failed?: boolean }
interface CollectionOptions { repo?: string }
interface RunnerRemovalOptions extends OperationOptions, CollectionOptions { allowDestructive?: boolean }
interface RedeliveryOptions extends OperationOptions, CollectionOptions {}
interface InteractionOptions extends OperationOptions, CollectionOptions {}

interface InteractionRequest {
  limit: 'existing_users' | 'contributors_only' | 'collaborators_only';
  duration: 'one_day' | 'three_days' | 'one_week' | 'one_month' | 'six_months';
}
```

Each one is the [`ops` command](../commands/ops.md) of the same operation. The two listings and `showInteractionLimit` only read and print. Without `repo`, runners, webhooks and interaction limits are those of the organization.

## Inspection

### inspectCapabilities

```ts
function inspectCapabilities(client: Octokit, scope: OwnerScope, repo?: string): Promise<InspectedCapabilities>;
function inspectMembers(client: Octokit, scope: OwnerScope, now?: Date): Promise<InspectedMembers>;
function inspectApps(client: Octokit, scope: OwnerScope): Promise<InspectedApps>;

function reportInspectedConfig(entries: InspectedOwner[], say?: (line: string) => void): void;
function reportInspectedCapabilities(owner: string, report: InspectedCapabilities, say?: (line: string) => void): void;
function reportInspectedMembers(report: InspectedMembers, say?: (line: string) => void): void;
function reportInspectedApps(report: InspectedApps, say?: (line: string) => void): void;
```

The `inspect` functions only read, and return what [`inspect`](../commands/inspect.md) shows. Members and apps exist only in organizations. Each `report` function prints one result as the command does, to standard output or to `say`.

## Errors

```ts
class ConfigError extends Error {
  constructor(message: string, code?: ErrorCode);
  readonly code: ErrorCode;
  readonly marked: string;
}

class AuthError extends Error {
  constructor(message: string, code?: ErrorCode);
  readonly code: ErrorCode;
}

class GeneratedPlanError extends Error {
  readonly code: 'config.not-written';
}

abstract class StoppedError extends Error {
  constructor(message: string, status: number);
  readonly status: number;
  abstract readonly code: 'github.rate-limit' | 'auth.rejected';
}

class RateLimitError extends StoppedError {
  constructor(status: number, resetsAt: number);
  readonly code: 'github.rate-limit';
}
```

| Name | What it does |
| --- | --- |
| `ConfigError` | A configuration, a selection, a request or a file that is refused. `marked` is the message as the command line prints it. |
| `AuthError` | A missing, refused or insufficient token. |
| `GeneratedPlanError` | The plan of what `initConfig` would write is not empty, so no file was written. |
| `StoppedError` | A request after which GitHub is not asked for anything more in that work. `code` says why: `github.rate-limit`, or `auth.rejected` when GitHub stops accepting a token that it had accepted. `status` is the HTTP status. Exported since `1.3.2`. |
| `RateLimitError` | A `StoppedError` for a rate limit that the client does not wait for. The message of one made by the client says when the limit resets. Exported since `1.3.2`. |

A client from [`createClient`](#createclient) throws these two from its requests. `plan` does not throw one that stops the reading of a repository: it reports that repository in `errors`. `apply` throws after planning when the client sends nothing more.

Any other request that GitHub does not answer as asked throws the error of Octokit, which has a `status`.

## Codes

```ts
const EXIT_SUCCESS: 0;
const EXIT_CHANGES_PENDING: 1;
const EXIT_USAGE_ERROR: 2;
const EXIT_AUTH_ERROR: 3;
const EXIT_BLOCKED: 4;
const EXIT_FAILED: 5;

const ERROR_CODES: Readonly<Record<ErrorCode, string>>;
const BLOCKED_CODES: Readonly<Record<BlockedCode, string>>;
const WARNING_CODES: Readonly<Record<WarningCode, string>>;
```

The [exit codes](../commands/execution-contract.md#exit-codes), and every [code](codes.md) with its meaning.

## Stability

Since `1.0.0`, what the package root exports keeps its name and arguments in every `1.x`. See [what stays the same](../releases/compatibility.md). The [changes for programmatic callers](index.md) of each version are on the reference overview.
