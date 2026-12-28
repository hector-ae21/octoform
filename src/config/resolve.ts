import { asWritten, external } from '../report/format.js';
import { accessSync, constants, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve as resolvePath, sep } from 'node:path';
import { CONFIG, OWNER_BLOCK, POLICY_SET, REPO_ENTRY, isDotSegment, textProblem } from './shape.js';
import { carried, mergeByShape, withoutNullEntryFields } from './merge.js';
import { sourceDigest } from './digest.js';
import { readYaml } from './yaml.js';
import { findCredentialShapedValue } from './credential-scan.js';
import { ownerLoginProblem } from './identifier.js';
import { duplicateProblem } from './duplicates.js';
import { contradictionProblem } from './contradictions.js';
import { entryNamed, includesName, nameKey, sameName } from '../core/names.js';
import type {
  Config,
  ConfigVersion,
  ErrorCode,
  Field,
  MergeTrace,
  ObjectShape,
  OwnerBlock,
  OwnerScope,
  PolicySet,
  Problem,
  RepoState,
  ResolvedConfig,
  ValueShape,
} from '../types/index.js';

export class ConfigError extends Error {
  /** The message with values from outside still marked, for printing. */
  readonly marked: string;

  constructor(
    message: string,
    readonly code: ErrorCode = 'config.invalid',
  ) {
    super(asWritten(message));
    this.marked = message;
  }
}

/** The only configuration contract version this release accepts. */
export const CONFIG_VERSION: ConfigVersion = 1;

/**
 * Load a configuration file and normalize it to one scope per owner.
 *
 * The file may be written in either accepted shape. Callers never see which:
 * a single-owner file resolves to exactly one scope whose meaning is unchanged
 * from earlier releases.
 */
export function loadConfig(path: string): ResolvedConfig {
  const draft = resolveFile(resolvePath(path), [], new Map(), new Map(), new Set());
  return normalize(draft, path);
}

/**
 * Load a configuration the same way {@link loadConfig} does, and also return
 * a digest of every file that contributed to it — the root file and every
 * import, recursively, keyed by absolute path, and with what the YAML parser
 * warns about in any of them.
 *
 * Exists for the saved-plan artifact, which has to prove later that none of
 * those files changed since the plan was made. An ordinary load has no use
 * for this and stays on the cheaper, simpler {@link loadConfig}.
 */
export function loadConfigWithSources(path: string): {
  config: ResolvedConfig;
  sourceDigests: Record<string, string>;
  /** Whether the file names its account with `owner` rather than `owners`. */
  singleOwnerForm: boolean;
  /** Each with the code `config.yaml-warning`, naming a file and a position. */
  warnings: Problem[];
} {
  return loadConfigWithOverrides(path, new Map());
}

/**
 * Load a configuration as {@link loadConfigWithSources} does, taking the text of
 * some of its files from memory, so that a change can be judged before it is
 * written.
 *
 * @param path - The root configuration file.
 * @param overrides - The text to use instead of what is on disk, by absolute path.
 */
export function loadConfigWithOverrides(
  path: string,
  overrides: ReadonlyMap<string, string>,
): ReturnType<typeof loadConfigWithSources> {
  return load(path, overrides);
}

/**
 * Load a configuration as {@link loadConfigWithSources} does, following who
 * wrote every value of every policy.
 *
 * @param path - The root configuration file.
 * @returns What was loaded, with the trace {@link policyFor} takes.
 */
export function loadConfigTraced(
  path: string,
): ReturnType<typeof loadConfigWithSources> & { trace: MergeTrace } {
  const trace: MergeTrace = new WeakMap();
  return { ...load(path, new Map(), trace), trace };
}

function load(
  path: string,
  overrides: ReadonlyMap<string, string>,
  trace?: MergeTrace,
): ReturnType<typeof loadConfigWithSources> {
  const sources = new Map<string, string>();
  const warned = new Set<string>();
  const draft = resolveFile(resolvePath(path), [], sources, overrides, warned, trace);
  return {
    config: normalize(draft, path, trace),
    sourceDigests: Object.fromEntries(sources),
    singleOwnerForm: !draft.owners,
    warnings: [...warned].map((message) => ({ code: 'config.yaml-warning', message })),
  };
}

/** Read, parse, validate and fold in this file's own imports, most general first. */
function resolveFile(
  absolutePath: string,
  stack: string[],
  sources: Map<string, string>,
  overrides: ReadonlyMap<string, string>,
  warned: Set<string>,
  trace?: MergeTrace,
): Config {
  if (stack.includes(absolutePath)) {
    throw new ConfigError(
      `Circular import:\n  ${[...stack, absolutePath].map(external).join('\n  imports -> ')}`,
    );
  }
  const nextStack = [...stack, absolutePath];

  let raw: string;
  try {
    raw = overrides.get(absolutePath) ?? readFileSync(absolutePath, 'utf8');
  } catch {
    throw new ConfigError(
      `Cannot read configuration file: ${external(absolutePath)}`,
      'config.not-found',
    );
  }
  sources.set(absolutePath, sourceDigest(raw));

  const parsed = parseYaml(raw, absolutePath, warned);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ConfigError(`${external(absolutePath)} is empty or is not a YAML mapping`);
  }

  const credentialPath = findCredentialShapedValue(parsed);
  if (credentialPath) {
    throw new ConfigError(
      `${external(absolutePath)}: "${credentialPath}" looks like a GitHub token and was rejected. ` +
        `Configuration files must never contain credential values — pass a token to octoform ` +
        `directly, or through GITHUB_TOKEN/GH_TOKEN, instead.`,
    );
  }

  validateObject(parsed, CONFIG, absolutePath, '');
  const file = parsed as Config;
  validateVersion(file, absolutePath);
  fillEmptyOwners(file);

  const { imports = [], ...ownContent } = withoutNullEntryFields(
    { kind: 'object', of: () => CONFIG },
    file,
  );
  resolveFileSources(ownContent, dirname(absolutePath));
  if (trace) recordWriters(ownContent, absolutePath, trace);

  let merged: Config | undefined;
  for (const importPath of imports) {
    const importedAbsolute = resolvePath(dirname(absolutePath), importPath);
    refuseOtherThanConfiguration(importPath, importedAbsolute, absolutePath);
    const imported = resolveFile(importedAbsolute, nextStack, sources, overrides, warned, trace);
    merged = merged ? mergeConfig(merged, imported, trace) : imported;
  }

  return mergeConfig(merged ?? {}, ownContent, trace);
}

/**
 * Note, on every policy set a file writes, which layer and file wrote each key.
 * The sets are replaced by copies, so that one YAML alias used in two layers is
 * followed as two.
 */
function recordWriters(draft: Config, file: string, trace: MergeTrace): void {
  const record = <T>(value: T, layer: string): T => {
    if (!isMapping(value)) return value;
    const entries = Object.entries(value).map(([key, held]) => [key, record(held, layer)] as const);
    const copy = Object.fromEntries(entries);
    trace.set(copy, new Map(entries.map(([key, held]) => [key, [{ layer, file, value: held }]])));
    return copy as T;
  };
  const recordEach = <T extends object>(sets: T, group: string): T =>
    Object.fromEntries(
      Object.entries(sets).map(([name, set]) => [name, record(set, `${group}.${name}`)]),
    ) as T;
  const recordBlock = (block: OwnerBlock, prefix: string): OwnerBlock => {
    if (block.defaults) block.defaults = record(block.defaults, `${prefix}defaults`);
    if (block.types) block.types = recordEach(block.types, `${prefix}types`);
    if (block.repos) block.repos = recordEach(block.repos, `${prefix}repos`);
    return block;
  };

  recordBlock(draft, '');
  if (draft.policies) draft.policies = recordEach(draft.policies, 'policies');
  if (draft.owners) {
    draft.owners = Object.fromEntries(
      Object.entries(draft.owners).map(([login, block]) => [
        login,
        recordBlock({ ...block }, `owners.${login}.`),
      ]),
    );
  }
}

/** The extensions a file named by `imports` may have, in lower case. */
const IMPORTABLE = new Set(['.yml', '.yaml', '.json']);

const importable = (name: string): boolean => IMPORTABLE.has(extname(name).toLowerCase());

function realPathOf(path: string): string | undefined {
  try {
    return realpathSync.native(path);
  } catch {
    return undefined;
  }
}

/**
 * Whether a file may be read on the word of a configuration or of an argument:
 * named as a configuration file, both as written and with every link followed,
 * and a regular file.
 */
export function isConfigurationFile(path: string): boolean {
  const real = realPathOf(path);
  if (real === undefined || !importable(path) || !importable(real)) return false;
  return statSync(real).isFile();
}

/**
 * Refuse an import that is not named as a configuration file, or that a link
 * leads to one that is not. An error about a file can name the keys and values
 * it read, so only such a file is opened on the word of another.
 */
function refuseOtherThanConfiguration(written: string, path: string, importer: string): void {
  const real = realPathOf(path);
  if (importable(path) && (real === undefined || importable(real))) return;
  const target = importable(path) && real !== undefined ? ` leads to ${external(real)}, which` : '';
  throw new ConfigError(
    `${external(importer)}: imports "${external(written)}"${target} is not a .yml, .yaml or .json ` +
      `file, so it was not read.`,
  );
}

/**
 * Parse one file, never repeating its text, and collect what the parser only
 * warns about.
 */
function parseYaml(raw: string, path: string, warned: Set<string>): unknown {
  const read = readYaml(raw);
  if ('problem' in read) {
    throw new ConfigError(`${external(path)} is not valid YAML${read.problem}.`);
  }
  for (const warning of read.warnings) {
    warned.add(`The YAML parser warns about ${path}${warning}. The file was read anyway.`);
  }
  return read.value;
}

/** An owner declared with nothing under it is an owner with an empty block. */
function fillEmptyOwners(file: Config): void {
  if (!file.owners) return;
  file.owners = Object.fromEntries(
    Object.entries(file.owners).map(([login, block]) => [login, block ?? {}]),
  );
}

function validateVersion(file: Config, path: string): void {
  if (file.version === undefined) return;
  if (file.version !== CONFIG_VERSION) {
    throw new ConfigError(
      `${external(path)}: version is ${JSON.stringify(file.version)}, but this release of octoform ` +
        `only accepts version ${CONFIG_VERSION}. Upgrade octoform, or write the file ` +
        `against version ${CONFIG_VERSION}.`,
    );
  }
}

/**
 * Reject a key the schema does not declare, naming the file and the path that
 * declared it.
 *
 * Accepting an unrecognized key silently is the failure mode that costs the
 * most to diagnose: the file looks like it asks for something, the tool reports
 * no changes, and nothing says the two facts are related.
 */
function validateObject(value: unknown, shape: ObjectShape, file: string, path: string): void {
  refuseProblem(shape.guard?.(value), file, path);
  if (!isMapping(value)) {
    throw new ConfigError(`${external(file)}: ${describe(path)} must be a mapping`);
  }
  for (const [key, child] of Object.entries(value)) {
    const field: Field | undefined = Object.hasOwn(shape.fields, key)
      ? shape.fields[key]
      : undefined;
    if (!field) {
      throw new ConfigError(
        `${external(file)}: unknown key "${external(key)}" in ${describe(path)}.${suggestion(key, shape)}`,
        'config.unknown-key',
      );
    }
    if (child === null || child === undefined) continue;
    validateValue(child, field.shape, file, path ? `${path}.${key}` : key);
  }
  refuseProblem(shape.problem?.(value), file, path);
}

function refuseProblem(problem: string | undefined, file: string, path: string): void {
  if (problem === undefined) return;
  throw new ConfigError(`${external(file)}: ${describe(path)} ${external(problem)}.`);
}

function validateValue(value: unknown, shape: ValueShape, file: string, path: string): void {
  switch (shape.kind) {
    case 'any':
      refuseProblem(shape.problem?.(value), file, path);
      return;
    case 'scalar':
      if (isMapping(value) || Array.isArray(value)) {
        throw new ConfigError(
          `${external(file)}: ${describe(path)} must be a single value, not a collection`,
        );
      }
      if (!shape.values) requireType(value, shape, file, path);
      if (shape.form === 'owner/name' && !/^[^/\s]+\/[^/\s]+$/.test(String(value))) {
        throw new ConfigError(
          `${external(file)}: ${describe(path)} has to be owner/name, not "${external(String(value))}".`,
        );
      }
      requireAddressable(value, shape.form, file, path);
      requireMember(value, shape.values, file, path);
      return;
    case 'value-or-object':
      if (isMapping(value)) {
        validateObject(value, shape.of(), file, path);
      } else if (typeof value !== 'string' || !shape.values.includes(value)) {
        throw new ConfigError(
          `${file}: ${describe(path)} must be one of ${shape.values.join(', ')}, or a mapping ` +
            `with ${Object.keys(shape.of().fields).join(' or ')}.`,
        );
      }
      return;
    case 'scalar-list':
      requireList(value, file, path);
      for (const [index, item] of (value as unknown[]).entries()) {
        const at = `${path}[${index}]`;
        if (isMapping(item) || Array.isArray(item)) {
          throw new ConfigError(
            `${external(file)}: ${describe(`${external(path)}[${index}]`)} must be a single value`,
          );
        }
        if (!shape.values) requireType(item, shape, file, at);
        requireAddressable(item, shape.form, file, at);
        requireMember(item, shape.values, file, at);
      }
      return;
    case 'object':
      validateObject(value, shape.of(), file, path);
      return;
    case 'object-list':
      requireList(value, file, path);
      for (const [index, item] of (value as unknown[]).entries()) {
        validateObject(item, shape.of(), file, `${path}[${index}]`);
      }
      return;
    case 'map':
      if (!isMapping(value)) {
        throw new ConfigError(`${external(file)}: ${describe(path)} must be a mapping`);
      }
      if (shape.foldsCase) refuseSameName(Object.keys(value), file, path);
      if (shape.names === 'segment') {
        const dot = Object.keys(value).find(isDotSegment);
        if (dot !== undefined) {
          refuseProblem(`has an entry named "${dot}", which ${UNADDRESSABLE}`, file, path);
        }
      }
      for (const [key, item] of Object.entries(value)) {
        if (item === null || item === undefined) continue;
        const problem = shape.entryProblem?.(key, item);
        if (problem)
          throw new ConfigError(
            `${external(file)}: ${describe(`${path}.${key}`)} ${external(problem)}.`,
          );
        validateValue(item, shape.of(), file, `${path}.${key}`);
      }
      return;
  }
}

const UNADDRESSABLE = 'no request can name';

/** Refuse a value that would send a request to another address than the one it names. */
function requireAddressable(
  value: unknown,
  form: 'owner/name' | 'segment' | 'file-path' | undefined,
  file: string,
  path: string,
): void {
  if (form === undefined) return;
  const parts = form === 'segment' ? [value] : String(value).split('/');
  if (!parts.some(isDotSegment)) return;
  const what = form === 'segment' ? 'must not be "." or ".."' : 'must not have "." or ".." in it';
  refuseProblem(`${what}: the request would reach another address`, file, path);
}

function requireMember(
  value: unknown,
  values: readonly string[] | undefined,
  file: string,
  path: string,
): void {
  if (!values || values.includes(String(value))) return;
  throw new ConfigError(
    `${external(file)}: ${describe(path)} is ${JSON.stringify(value)}, which is not one of ` +
      `${values.join(', ')}.`,
  );
}

/** The words YAML 1.2 reads as text where a boolean was probably meant. */
const BOOLEAN_WORD = /^(yes|no|on|off|true|false|y|n)$/i;

/** Refuse a value that is not of the declared type, saying how to write it. */
function requireType(
  value: unknown,
  declared: { type?: 'boolean' | 'integer' | 'string'; minimum?: number; maximum?: number },
  file: string,
  path: string,
): void {
  const { type, minimum, maximum } = declared;
  const refuse = (expected: string): never => {
    throw new ConfigError(`${external(file)}: ${describe(path)} ${expected}.`);
  };
  if (type === 'string') refuseProblem(textProblem(value), file, path);
  if (type === 'boolean' && typeof value !== 'boolean') {
    refuse(
      typeof value === 'string' && BOOLEAN_WORD.test(value)
        ? `must be true or false. YAML reads "${value}" as text, so write true or false without quotes`
        : 'must be true or false',
    );
  }
  if (type !== 'integer') return;
  const held = value as number;
  if (Number.isInteger(value) && held >= (minimum ?? -Infinity) && held <= (maximum ?? Infinity)) {
    return;
  }
  const least = minimum === undefined ? '' : ` of at least ${minimum}`;
  const range = maximum === undefined ? least : ` from ${minimum} to ${maximum}`;
  const quoted = typeof value === 'string' && /^\d+$/.test(value) ? ', written without quotes' : '';
  refuse(`must be a whole number${range}${quoted}`);
}

/** Two keys of one map that GitHub would read as one name. */
function refuseSameName(keys: readonly string[], file: string, path: string): void {
  const seen = new Map<string, string>();
  for (const key of keys) {
    const other = seen.get(nameKey(key));
    if (other !== undefined) {
      throw new ConfigError(
        `${external(file)}: ${describe(path)} declares both "${other}" and "${external(key)}", which are one name ` +
          `to GitHub. Keep one of them.`,
      );
    }
    seen.set(nameKey(key), key);
  }
}

function requireList(value: unknown, file: string, path: string): void {
  if (!Array.isArray(value))
    throw new ConfigError(`${external(file)}: ${describe(path)} must be a list`);
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describe(path: string): string {
  return path === '' ? 'the root of the file' : `"${external(path)}"`;
}

/** Name the declared key a misspelling is closest to, when one is close enough. */
export function suggestion(key: string, shape: ObjectShape): string {
  const candidates = Object.keys(shape.fields)
    .map((candidate) => ({ candidate, distance: editDistance(key, candidate) }))
    .filter(({ candidate, distance }) => distance <= Math.max(2, Math.floor(candidate.length / 4)))
    .sort((left, right) => left.distance - right.distance);
  const best = candidates[0];
  return best ? ` Did you mean "${best.candidate}"?` : '';
}

function editDistance(left: string, right: string): number {
  const a = left.toLowerCase();
  const b = right.toLowerCase();
  let previous = Array.from({ length: b.length + 1 }, (_unused, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min(substitution, (previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1);
    }
    previous = current;
  }
  return previous[b.length] ?? Math.max(a.length, b.length);
}

/**
 * Rewrite every `files[].from` to the real path of its source, resolved against
 * the file that declared it, and refuse anything octoform should not be reading.
 *
 * A shared preset that seeds `files/dependabot/npm.yml` means a path next to
 * itself, not next to whichever configuration happens to import it — the same
 * rule `imports` already follows. Resolving it here, once, is what lets a
 * preset be imported from anywhere without its file references breaking, and
 * means nothing downstream has to remember which file a policy came from.
 *
 * The refusals are the boundary of what seeding a file means. It takes
 * something off the operator's disk and publishes it into a repository that
 * may well be public, so the file has to be one the configuration's own author
 * put there: a regular file whose path, as written and with every link
 * followed, stays inside the declaring file's directory and outside any `.git`
 * in it. A source that cannot be read is refused here rather than discovered
 * repository by repository, because a missing seed file is one mistake in one
 * place, not a finding about every repository it would have been copied to.
 */
function resolveFileSources(draft: Config, dir: string): void {
  const blocks: OwnerBlock[] = [draft, ...Object.values(draft.owners ?? {})];
  const sets: Array<PolicySet | undefined> = [
    ...Object.values(draft.policies ?? {}),
    ...blocks.flatMap((block) => [
      block.defaults,
      ...Object.values(block.types ?? {}),
      ...Object.values(block.repos ?? {}),
    ]),
  ];
  const base = resolvePath(dir);
  for (const set of sets) {
    for (const file of set?.files ?? []) {
      if (!file?.from) continue;
      file.from = seedSource(base, file.from);
    }
  }
}

/** The real path of one `files[].from` declared in `base`, once it is allowed. */
function seedSource(base: string, from: string): string {
  const outside = (path: string): boolean => path.startsWith('..') || isAbsolute(path);
  const refuseOutside = (): ConfigError =>
    new ConfigError(
      `files[].from "${external(from)}" resolves outside ${external(base)}. Seeding a file copies it from ` +
        `this machine into a repository, so the source has to live beside the configuration ` +
        `that names it.`,
    );

  const absolute = resolvePath(base, from);
  if (outside(relative(base, absolute))) throw refuseOutside();

  let real: string;
  let folder: string;
  let regular: boolean;
  try {
    real = realpathSync.native(absolute);
    folder = realpathSync.native(base);
    accessSync(real, constants.R_OK);
    regular = statSync(real).isFile();
  } catch {
    throw new ConfigError(
      `files[].from "${external(from)}" cannot be read (${external(absolute)}). A seed file is read at ` +
        `apply time, so a missing one would fail against every repository it was declared for.`,
    );
  }
  const within = relative(folder, real);
  if (outside(within)) throw refuseOutside();
  if (within.split(sep).some((segment) => segment.toLowerCase() === '.git')) {
    throw new ConfigError(
      `files[].from "${external(from)}" is inside a .git folder, which can hold a token, so it is ` +
        `not seeded.`,
    );
  }
  if (!regular) {
    throw new ConfigError(`files[].from "${external(from)}" is not a regular file.`);
  }
  return real;
}

/**
 * Fold `over` on top of `base`. `over` is the more specific layer: later
 * imports beat earlier ones, and a file's own content beats everything it
 * imports.
 */
function mergeConfig(base: Config, over: Config, trace?: MergeTrace): Config {
  if (base.owner && over.owner && !sameName(base.owner, over.owner)) {
    throw new ConfigError(
      `Conflicting "owner": "${external(base.owner)}" vs "${external(over.owner)}". A file meant to be shared across ` +
        `owners should not declare "owner" itself — only the file that is actually run should.`,
    );
  }

  return mergeByShape(CONFIG, base, over, trace);
}

/**
 * Turn a merged file into the owner scopes every command runs against.
 *
 * The shared root layer is folded underneath each owner's own block, so an
 * owner states only what differs. A single-owner file has no owner block at
 * all and becomes that same shared layer, named.
 */
function normalize(draft: Config, path: string, trace?: MergeTrace): ResolvedConfig {
  if (draft.owner && draft.owners) {
    throw new ConfigError(
      `${external(path)} resolves to both "owner" ("${external(draft.owner)}") and "owners" ` +
        `(${Object.keys(draft.owners).map(external).join(', ')}). Use one or the other: with both, there is no ` +
        `way to tell which account the root-level policy was written for.`,
    );
  }

  const shared = ownerBlockOf(draft);

  if (draft.owners) {
    if (draft.version === undefined) {
      throw new ConfigError(
        `${external(path)} declares "owners" but no "version". Add "version: ${CONFIG_VERSION}" at the ` +
          `root so the file states which configuration contract it is written against.`,
      );
    }
    if (draft.repos) {
      throw new ConfigError(
        `${external(path)} declares "repos" at the root alongside "owners". A bare repository name does ` +
          `not identify anything once more than one account is in scope — move each entry under ` +
          `the "owners" entry it belongs to.`,
      );
    }
  } else if (!draft.owner) {
    throw new ConfigError(
      `${external(path)} must declare an "owner" (a GitHub organization or personal account) or an ` +
        `"owners" mapping, either directly or through one of its imports.`,
    );
  }

  const policies = resolveNamedPolicies(draft.policies ?? {}, path, trace);
  const blocks: Array<[string, OwnerBlock, string]> = draft.owners
    ? Object.entries(draft.owners).map(([login, block]) => [
        login,
        mergeByShape(OWNER_BLOCK, shared, block, trace),
        `owners.${login}.`,
      ])
    : [[draft.owner ?? '', shared, '']];

  for (const [login, , prefix] of blocks) {
    const problem = ownerLoginProblem(login);
    if (problem) {
      throw new ConfigError(
        `${external(path)}: ${prefix ? external(prefix.slice(0, -1)) : '"owner"'} is not a GitHub account login — ` +
          `${problem}. Every declared owner is asked of the API by login, so one that cannot ` +
          `exist is a mistake worth catching here rather than as a 404 later.`,
      );
    }
  }

  return {
    version: draft.version ?? CONFIG_VERSION,
    owners: blocks.map(([login, fields, prefix]) =>
      expandScope(login, fields, policies, path, prefix, trace),
    ),
  };
}

/** The owner-level fields a file declares, without the ones that belong to the file itself. */
function ownerBlockOf(file: Config): OwnerBlock {
  const names = Object.keys(OWNER_BLOCK.fields) as Array<keyof OwnerBlock>;
  return Object.fromEntries(
    names.filter((name) => file[name] !== undefined).map((name) => [name, file[name]]),
  ) as OwnerBlock;
}

function expandScope(
  owner: string,
  fields: OwnerBlock,
  policies: ReadonlyMap<string, PolicySet>,
  path: string,
  prefix: string,
  trace?: MergeTrace,
): OwnerScope {
  const where = (suffix: string): string => `${external(path)}: ${external(prefix + suffix)}`;
  const expand = <T extends PolicySet>(
    entries: Record<string, T>,
    shape: ObjectShape,
    group: string,
  ): Record<string, T> =>
    Object.fromEntries(
      Object.entries(entries)
        .filter(([, value]) => isManaged(value))
        .map(([key, value]) => [
          key,
          applyPolicies(value, shape, policies, where(`${group}.${key}`), trace),
        ]),
    );

  const scope: OwnerScope = {
    owner,
    ...fields,
    ...(fields.defaults
      ? {
          defaults: applyPolicies(fields.defaults, POLICY_SET, policies, where('defaults'), trace),
        }
      : {}),
    ...(fields.types ? { types: expand(declaredTypes(fields.types), POLICY_SET, 'types') } : {}),
    ...(fields.repos ? { repos: expand(fields.repos, REPO_ENTRY, 'repos') } : {}),
  };
  validateTypeReferences(scope, path);
  const duplicate = duplicateProblem(scope, prefix);
  if (duplicate) throw new ConfigError(`${external(path)}: ${external(duplicate)}`);
  const contradiction = contradictionProblem(scope, prefix);
  if (contradiction) throw new ConfigError(`${external(path)}: ${external(contradiction)}`);
  return scope;
}

/**
 * Resolve every named policy once, following references between them.
 *
 * A policy that references another is expanded depth first, so the order two
 * layers were written in is the order they are folded, whichever of them was
 * reached first.
 */
function resolveNamedPolicies(
  declared: Record<string, PolicySet>,
  path: string,
  trace?: MergeTrace,
): ReadonlyMap<string, PolicySet> {
  const resolved = new Map<string, PolicySet>();

  const expand = (name: string, stack: string[], where: string): PolicySet => {
    const cached = resolved.get(name);
    if (cached) return cached;
    if (stack.includes(name)) {
      throw new ConfigError(
        `Circular policy reference:\n  ${[...stack, name].map(external).join('\n  policies -> ')}`,
      );
    }
    const declaration = declared[name];
    if (!declaration) throw unknownPolicy(name, Object.keys(declared), where);
    const { policies: references = [], ...own } = declaration;
    let out: PolicySet = {};
    for (const reference of references) {
      const referenced = expand(
        reference,
        [...stack, name],
        `${external(path)}: policies.${external(name)}`,
      );
      out = mergeByShape(POLICY_SET, out, referenced, trace);
    }
    const expanded = mergeByShape(
      POLICY_SET,
      out,
      carried(trace, declaration, own as PolicySet),
      trace,
    );
    resolved.set(name, expanded);
    return expanded;
  };

  for (const name of Object.keys(declared)) expand(name, [], `${external(path)}: policies`);
  return resolved;
}

/** Fold a layer's named policy references in underneath its own keys. */
function applyPolicies<T extends PolicySet>(
  layer: T,
  shape: ObjectShape,
  policies: ReadonlyMap<string, PolicySet>,
  where: string,
  trace?: MergeTrace,
): T {
  const { policies: references, ...own } = layer;
  carried(trace, layer, own);
  if (!references || references.length === 0) return own as T;
  let out: PolicySet = {};
  for (const reference of references) {
    const policy = policies.get(reference);
    if (!policy) throw unknownPolicy(reference, [...policies.keys()], where);
    out = mergeByShape(POLICY_SET, out, policy, trace);
  }
  return mergeByShape(shape, out as T, own as T, trace);
}

function unknownPolicy(name: string, known: string[], where: string): ConfigError {
  return new ConfigError(
    `${external(where)} references the policy "${external(name)}", which is not declared under "policies"` +
      (known.length > 0 ? ` (known: ${known.sort().map(external).join(', ')})` : '') +
      '.',
  );
}

/** A type declared with nothing under it is a type that sets nothing. */
function declaredTypes(types: Record<string, PolicySet | null>): Record<string, PolicySet> {
  return Object.fromEntries(Object.entries(types).map(([name, policy]) => [name, policy ?? {}]));
}

function validateTypeReferences(scope: OwnerScope, path: string): void {
  const knownTypes = Object.keys(scope.types ?? {});
  for (const [name, entry] of Object.entries(scope.repos ?? {})) {
    if (entry?.type && knownTypes.length > 0 && !knownTypes.includes(entry.type)) {
      throw new ConfigError(
        `${external(path)}: ${external(scope.owner)}/${external(name)} declares the type "${external(entry.type)}", which is not declared ` +
          `under "types" for that owner (known: ${knownTypes.map(external).join(', ')})`,
      );
    }
  }
}

/**
 * Resolve the policy that applies to one repository.
 *
 * Precedence, widest to narrowest: `defaults`, `types.<type>`, then
 * `repos.<name>`.
 * A repository with no type simply skips that middle layer.
 */
export function resolvePolicy(scope: OwnerScope, repo: RepoState): PolicySet {
  return policyFor(scope, repo);
}

/**
 * {@link resolvePolicy} from the two things it reads about a repository.
 *
 * @param trace - The trace of the load that built `scope`, to follow it further.
 */
export function policyFor(
  scope: OwnerScope,
  repo: Pick<RepoState, 'name' | 'type'>,
  trace?: MergeTrace,
): PolicySet {
  let policy = mergeByShape<PolicySet>(POLICY_SET, undefined, scope.defaults, trace);

  const type = typeFor(scope, repo);
  if (type && scope.types?.[type]) {
    policy = mergeByShape(POLICY_SET, policy, scope.types[type], trace);
  }

  const entry = entryNamed(scope.repos, repo.name)?.[1];
  if (entry) {
    const { type: _declaredType, ...rest } = entry;
    policy = mergeByShape(POLICY_SET, policy, carried(trace, entry, rest), trace);
  }

  return policy;
}

/**
 * The type recorded for a repository. The custom property is the usual source,
 * but a type declared in the configuration file wins: it lets the tool work on
 * an organization whose plan does not offer custom properties at all, and is
 * the only source available on a personal account, which has no custom
 * properties API to read from.
 */
export function repoType(scope: OwnerScope, repo: RepoState): string | undefined {
  return typeFor(scope, repo);
}

function typeFor(scope: OwnerScope, repo: Pick<RepoState, 'name' | 'type'>): string | undefined {
  return entryNamed(scope.repos, repo.name)?.[1]?.type ?? repo.type;
}

export function isExcluded(scope: OwnerScope, name: string): boolean {
  return includesName(scope.exclude?.repos ?? [], name);
}

/** True when a value is being managed, i.e. it is neither absent nor canceled. */
export function isManaged<T>(value: T | null | undefined): value is T {
  return value !== undefined && value !== null;
}
