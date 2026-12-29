---
title: API de la biblioteca
description: Cada función, clase y constante que exporta el paquete de Octoform, para cargar una configuración, planificar y aplicar desde tu programa.
---

El paquete `@hector21/octoform` también es una biblioteca. Hace desde tu programa lo que hace la línea de comandos: carga una configuración, lee GitHub, planifica y aplica.

```console
npm install --save-exact @hector21/octoform@1.6.0
```

Necesita Node.js 22 o posterior y es un módulo ES: usa `import`. `require()` falla con `ERR_PACKAGE_PATH_NOT_EXPORTED`. Incluye las declaraciones de tipos.

Esta página enumera todas las funciones, clases y constantes que exporta el paquete. Exporta muchos más tipos de los que describe aquí: la [referencia TypeDoc en JSON](https://github.com/hector-ae21/octoform/releases/download/v1.6.0/api.json) de la versión los incluye todos. El [punto de entrada](https://github.com/hector-ae21/octoform/blob/v1.4.0/src/index.ts) es el origen de la lista.

<a id="examples"></a>
## Ejemplos

Los tres ejemplos usan esta configuración:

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

<a id="load-a-configuration"></a>
### Cargar una configuración

Solo lee ficheros. No necesita token.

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

<a id="plan"></a>
### Planificar

Toma el token de `GITHUB_TOKEN` o `GH_TOKEN` y solo lee.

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

Para una organización con los repositorios `api` y `web`, ambos con la wiki y los proyectos activados, imprime:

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

<a id="save-a-plan-and-apply-it"></a>
### Guardar un plan y aplicarlo

`savePlan` y `applySavedPlan` existen desde `1.3.0`. Aquí el segundo escribe en GitHub.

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

<a id="conventions"></a>
## Convenciones

- `client` es lo que devuelve [`createClient`](#createclient), y `scope` es una entrada de los `owners` de una [configuración cargada](#loadconfig).
- Las funciones que resuelven a un `number` dan el [código de salida](../commands/execution-contract.md#exit-codes) con el que terminaría el comando. [`audit`](#audit) es la excepción.
- Las funciones que imprimen escriben en la salida estándar, y las que preguntan leen la respuesta de la entrada estándar. Pasa `yes` para escribir sin que pregunten. Una pregunta sin respuesta cuenta como un no.
- Ninguna función comprueba los scopes del token, salvo [`savePlan`](#saveplan) y [`applySavedPlan`](#applysavedplan). Llama antes a [`requireScopes`](#requirescopes).

<a id="configuration"></a>
## Configuración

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

Las dos leen el fichero y todo lo que importa, lo comprueban y dan un ámbito por cuenta, tenga la [forma](../configuration/index.md) que tenga el fichero. Son síncronas y no contactan con nada. Lanzan [`ConfigError`](#errors).

`loadConfigWithSources` añade el SHA-256 de cada fichero leído, por ruta absoluta, si el fichero usa la forma de un solo `owner` y las advertencias del analizador YAML.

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

| Nombre | Qué hace |
| --- | --- |
| `selectOwners` | Las cuentas declaradas con esos logins, o todas si la lista está vacía. Lanza `ConfigError` si un login no está declarado. |
| `resolvePolicy` | La política de un repositorio: `defaults`, después su tipo y después `repos.<name>`. |
| `repoType` | El tipo que la configuración declara para el repositorio o, si no, `repo.type`. |
| `isExcluded` | Si `exclude.repos` nombra el repositorio. |
| `isManaged` | Si un valor declarado no está ausente ni es `null`, que lo cancela. |
| `notApplicable` | Las [declaraciones que no se aplican](../commands/inspect.md#declarations-that-do-not-apply) a ese tipo de cuenta. |
| `describeNotApplicable` | Uno de esos hallazgos como una frase. |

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

| Nombre | Qué hace |
| --- | --- |
| `validateConfig` | Lo que hace [`config validate`](../commands/config.md): imprime lo que declara el fichero y devuelve `0`. |
| `migrateConfig` | Lo que hace [`config migrate`](../commands/config.md): imprime los ficheros migrados y solo los escribe con `write`. |
| `migrateToMultiOwner` | Convierte el contenido de un fichero de un solo propietario a la forma de varios, sin tocar el disco. |
| `inspectConfig` | La política resuelta de cada ámbito, como la imprime [`inspect config`](../commands/inspect.md). Sin conexión. |
| `initConfig` | Lo que hace [`init`](../commands/init.md), desde `1.1.0`. Solo lee GitHub y escribe `path`, que no debe existir. Lanza `ConfigError` o `GeneratedPlanError`, y también falla si un límite de peticiones o un token rechazado interrumpen una lectura. |

### sourceDigest

```ts
function sourceDigest(raw: string): string;
function structuralDigest(value: unknown): string;

const CONFIG_VERSION: 1;
const UNREADABLE: unique symbol;
```

| Nombre | Qué hace |
| --- | --- |
| `sourceDigest` | SHA-256, en hexadecimal, del contenido de un fichero. |
| `structuralDigest` | SHA-256 de un valor escrito como JSON con las claves ordenadas, para que su orden no lo cambie. |
| `CONFIG_VERSION` | El único `version` que puede declarar una configuración. |
| `UNREADABLE` | Representa un valor que no se ha podido leer. No es lo mismo que `null`, que significa sin valor. |

<a id="client"></a>
## Cliente

### createClient

```ts
function createClient(token?: string | (() => string | undefined), options?: ClientOptions): Octokit;

interface ClientOptions {
  announce?: (message: string) => void;
}

const REST_API_VERSION: '2026-03-10';
```

Un cliente [Octokit](https://github.com/octokit/rest.js). Sin token toma `GITHUB_TOKEN` y después `GH_TOKEN`, y lanza [`AuthError`](#errors) si no hay ninguno o no puede ser un token.

Envía `REST_API_VERSION` en cada petición REST, espera los límites de peticiones cortos y repite una lectura fallida. Una escritura que puede haberse hecho nunca se envía dos veces. `announce` recibe sus avisos, como una espera. Desde `1.3.1` rechaza una petición cuya ruta [se resolvería como otra](../configuration/index.md#names-and-paths).

Usa este cliente con las demás funciones: uno que construyas tú no hace nada de esto.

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

| Nombre | Qué hace |
| --- | --- |
| `requireScopes` | Lanza `AuthError` si a un token clásico le falta alguno de los scopes. Un token sin scopes clásicos pasa. Devuelve las peticiones que quedan. |
| `rateLimitWarning` | Una línea de aviso cuando queda el 10 % de las peticiones o menos. |
| `authenticatedLogin` | El login del usuario, o el del bot de una instalación de app. |

<a id="reading-github"></a>
## Lectura de GitHub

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

| Nombre | Qué hace |
| --- | --- |
| `discoverOwner` | Si un login es una organización o una cuenta personal, y su id numérico. Se pregunta una vez por cliente. |
| `detectOwnerKind` | Solo el tipo. |
| `listRepos` | Los repositorios de la cuenta. Lanza un error si el listado se rechaza. |
| `getRepoDetail` | Lo que un plan compara de un repositorio. Pasa la política para que se lea lo que declara. |
| `readRepoFile` | El texto de un fichero, o `null` si no existe. Lanza un error ante cualquier otro fallo. |
| `readPropertyValues` | Una propiedad personalizada de cada repositorio de una organización. `undefined` si no se pueden leer los valores. |
| `getOrganizationDetail` | Los ajustes de la organización. `undefined` si falla, y el fallo llega a `onError`. |
| `readTeams` | Los equipos que el token puede ver, por slug. `undefined` si falla. |
| `readOrganizationPeople` | Propietarios, miembros, colaboradores externos e invitaciones. Lanza un error si falla. |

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

| Nombre | Qué hace |
| --- | --- |
| `detectRulesetCapability` | Si la cuenta y el token pueden gestionar rulesets en un repositorio privado. |
| `capability` | Construye un `CapabilityResult` con la hora actual. |

<a id="planning"></a>
## Planificación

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

`plan` compara una cuenta con su política y solo lee. Imprime el informe del comando salvo que indiques `quiet`. Un repositorio que no se puede leer queda en `errors`. La organización se compara cuando la ejecución no se acota con `repo`, `type` ni `repos`, o cuando `organization` es `true`. Un cambio sin `repo` pertenece a la cuenta.

`concurrency` es el número de repositorios que se leen a la vez, 4 por defecto. Desde `1.3.2`, `plan` lanza [`ConfigError`](#errors) si no es un entero positivo, antes de pedir nada a GitHub.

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

Las comparaciones que hay detrás de `plan`. No envían ninguna petición. `repo` es lo que devolvió [`getRepoDetail`](#listrepos). El estado `observed` de una organización lo montas tú; `plan` lo hace por ti. Pasa `actor`, el login autenticado, para que ningún cambio le quite acceso.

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

| Nombre | Qué hace |
| --- | --- |
| `formatChange` | Un cambio en una línea, `key: from -> to`, con el motivo del bloqueo o el aviso. |
| `groupByRepo` | Los cambios por repositorio, ordenados por nombre. Los de la cuenta tienen su propio encabezado. |
| `printable` | Un valor con los caracteres de control escapados, seguro para un terminal. |
| `classifyRepo` | El tipo de la primera regla que coincide. `UNREADABLE` cuando una regla necesita un fichero que no se ha podido leer. |
| `pathsUsedBy` | Los ficheros que necesitan las reglas. |

<a id="writing"></a>
## Escritura

> [!WARNING]
> Las funciones de esta sección pueden modificar GitHub, salvo `audit`.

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

Lo que hace [`apply`](../commands/apply.md) para una cuenta: planifica, imprime los cambios, pregunta y escribe. Con `yes` no pregunta. Los [cambios destructivos](../commands/apply.md#destructive-changes) necesitan entonces `allowDestructive`; si no, no se aplica nada y `refused` explica por qué. `summarizeApply` cuenta los resultados.

Desde `1.3.2`, `apply` lanza [`ConfigError`](#errors) si `concurrency` no es un entero positivo, antes de pedir nada a GitHub.

### applyRepoChanges

```ts
function applyRepoChanges(client: Octokit, owner: string, repo: string, planned: Change[]): Promise<AppliedChange[]>;
function applyOrganizationChanges(client: Octokit, owner: string, planned: Change[]): Promise<AppliedChange[]>;
function applyPropertyValues(client: Octokit, owner: string, planned: Change[]): Promise<AppliedChange[]>;
```

Las escrituras que hay detrás de `apply`, para cambios que ha devuelto un plan. Un cambio bloqueado no se envía. `applyPropertyValues` solo toma los cambios cuya clave empieza por `properties.`.

No preguntan ni miran el riesgo: un cambio destructivo se aplica. Revisa los cambios antes de pasarlos.

### audit

```ts
function audit(client: Octokit, scope: OwnerScope): Promise<number>;
function classify(client: Octokit, scope: OwnerScope, options?: { apply?: boolean; yes?: boolean }): Promise<number>;
function propertiesSync(client: Octokit, scope: OwnerScope, options?: { yes?: boolean }): Promise<number>;
```

| Nombre | Qué hace |
| --- | --- |
| `audit` | Lo que hace [`audit`](../commands/audit.md). Solo lee. Devuelve el número de hallazgos, más uno cuando no se han podido comprobar los tipos registrados. |
| `classify` | Lo que hace [`classify`](../commands/classify.md). Solo escribe con `apply`. |
| `propertiesSync` | Lo que hace [`properties sync`](../commands/properties-sync.md). |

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

Lo que hacen [`edit set` y `edit unset`](../commands/edit.md): escribe el fichero de configuración y después aplica los cambios que causa la edición. `yamlSync: false` es `--no-yaml-sync`. Lanza `ConfigError` si la petición o la configuración editada no son válidas.

<a id="saved-plans"></a>
## Planes guardados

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

Desde `1.3.0`, lo que hace [`plan --out`](../commands/plan.md#saving-a-plan). No imprime ni cambia nada en GitHub. El plan dura 60 minutos salvo que `expiryMinutes` diga otra cosa. Lanza `ConfigError` si se rechaza la configuración, la selección o la ruta, `AuthError` si falta un scope, y no escribe ningún fichero si no se puede planificar una cuenta. Desde `1.3.2` lanza también `ConfigError` si `concurrency` no es un entero positivo, antes de pedir nada a GitHub.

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

Desde `1.3.0`, lo que hace [`apply --plan`](../commands/apply.md), con las mismas comprobaciones. Solo imprime a través de `io`, y sin `yes` ni `io` no aplica nada. `configPath` rechaza un plan hecho con otro fichero de configuración.

Un plan rechazado queda en `error`, o en el `error` de una cuenta. Lanza `ConfigError` si el fichero no es un plan guardado y `AuthError` si falta un scope. Desde `1.3.2` lanza también `ConfigError` si `concurrency` no es un entero positivo, antes de pedir nada a GitHub.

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

| Nombre | Qué hace |
| --- | --- |
| `buildPlanArtifact` | El contenido de un plan guardado, a partir de resultados que ya tienes. Los dos mapas usan el login como clave. No escribe nada y lanza `ConfigError` sin `actor`. |
| `readPlanArtifact` | Lee un plan guardado. Lanza `ConfigError` si el fichero no lo es. |
| `verifyPlanArtifact` | Comprueba la versión, la caducidad, el actor, los ids de las cuentas y los ficheros de configuración de un plan. No compara con GitHub; eso lo hace `applySavedPlan`. |

<a id="members"></a>
## Miembros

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

Lo que hacen los [comandos `members`](../commands/members.md). Cada uno actúa sobre una persona y pregunta antes. `role` se aplica a una invitación y por defecto es `direct_member`. Con `yes`, `removeMember` y `convertMember` necesitan además `allowDestructive`.

Pasa `actor`, de [`authenticatedLogin`](#requirescopes): sin él no se elimina ni se convierte a ningún propietario de la organización.

<a id="operations"></a>
## Operaciones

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

Cada una es el [comando `ops`](../commands/ops.md) de la misma operación. Los dos listados y `showInteractionLimit` solo leen e imprimen. Sin `repo`, los runners, los webhooks y los límites de interacción son los de la organización.

<a id="inspection"></a>
## Inspección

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

Las funciones `inspect` solo leen y devuelven lo que muestra [`inspect`](../commands/inspect.md). Los miembros y las apps solo existen en las organizaciones. Cada función `report` imprime un resultado como lo hace el comando, en la salida estándar o en `say`.

<a id="errors"></a>
## Errores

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

| Nombre | Qué hace |
| --- | --- |
| `ConfigError` | Una configuración, una selección, una petición o un fichero rechazados. `marked` es el mensaje como lo imprime la línea de comandos. |
| `AuthError` | Un token ausente, rechazado o insuficiente. |
| `GeneratedPlanError` | El plan de lo que `initConfig` iba a escribir no está vacío, así que no se ha escrito ningún fichero. |
| `StoppedError` | Una petición tras la cual no se pide nada más a GitHub en ese trabajo. `code` indica por qué: `github.rate-limit`, o `auth.rejected` cuando GitHub deja de aceptar un token que había aceptado. `status` es el estado HTTP. Se exporta desde `1.3.2`. |
| `RateLimitError` | Un `StoppedError` por un límite de peticiones que el cliente no espera. El mensaje del que crea el cliente dice cuándo se restablece el límite. Se exporta desde `1.3.2`. |

Un cliente de [`createClient`](#createclient) lanza estos dos desde sus peticiones. `plan` no lanza el que interrumpe la lectura de un repositorio: notifica ese repositorio en `errors`. `apply` lanza después de planificar cuando el cliente ya no envía nada.

Cualquier otra petición que GitHub no responde como se pide lanza el error de Octokit, que tiene un `status`.

<a id="codes"></a>
## Códigos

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

Los [códigos de salida](../commands/execution-contract.md#exit-codes) y cada [código](codes.md) con su significado.

<a id="stability"></a>
## Estabilidad

Desde `1.0.0`, lo que exporta la raíz del paquete conserva su nombre y sus argumentos en toda la serie `1.x`. Consulta [lo que se mantiene](../releases/compatibility.md). Los [cambios para quien programa](index.md) de cada versión están en la introducción de la referencia.
