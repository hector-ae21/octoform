/** Which changes close the difference between the declared and the stored security settings. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { nameKey, sameName } from '../../core/names.js';
import { external } from '../../report/format.js';
import { blockedBy, warnedBy, warnedIf } from '../diagnostics.js';
import { planAiScan } from '../ai-scan.js';
import { drafted } from '../drafts.js';
import { planRepositories, resolvedRepositories } from '../selected-repositories.js';
import { AI_SCAN_KEY, CONFIGURATIONS_KEY, IMMUTABLE_KEY, PATTERNS_KEY } from './endpoints.js';
import type { Draft } from '../drafts.js';
import type {
  Blocked,
  ExistingSecurityConfiguration,
  OrganizationSecurityPayload,
  OrganizationSecurityPolicy,
  OrganizationState,
  Risk,
  SecurityConfigurationPolicy,
} from '../../types/index.js';

/** Statuses under which a repository has the configuration, or is getting it. */
const ATTACHED: ReadonlySet<string> = new Set([
  'attached',
  'attaching',
  'updating',
  'enforced',
  'enterprise_enforced',
]);

/** The settings GitHub leaves out of a configuration when the plan does not offer them. */
const UNBUNDLED: ReadonlySet<string> = new Set(['code_security', 'secret_protection']);

/** Why a setting GitHub did not answer with cannot be compared. */
const unanswered = (name: string): Blocked =>
  UNBUNDLED.has(name)
    ? blockedBy(
        'unsupported.plan',
        `${name} is only available on an unbundled Advanced Security plan`,
      )
    : blockedBy('read.incomplete', `GitHub does not answer with ${name}`);

/** Whether a setting of a configuration turns a paid product on. */
function costs(name: string, value: unknown): boolean {
  if (name === 'advanced_security') return value !== 'disabled' && value !== null;
  return (name === 'code_security' || name === 'secret_protection') && value === 'enabled';
}

const riskOf = (settings: Record<string, unknown>): Risk =>
  Object.entries(settings).some(([name, value]) => costs(name, value)) ? 'cost' : 'sensitive';

const text = (value: unknown): unknown =>
  typeof value === 'object' && value !== null
    ? Object.entries(value)
        .map(([name, held]) => `${name}: ${String(held)}`)
        .join(', ')
    : value;

/** Whether every declared member of an options object is what is stored. */
function matches(stored: unknown, wanted: unknown): boolean {
  if (typeof wanted !== 'object' || wanted === null) return stored === wanted;
  if (typeof stored !== 'object' || stored === null) return false;
  const held = stored as Record<string, unknown>;
  return Object.entries(wanted).every(([name, value]) => (held[name] ?? null) === value);
}

/** The body members a declared configuration manages, apart from its name. */
function declaredBody(wanted: SecurityConfigurationPolicy): Record<string, unknown> {
  const { description, settings, enforcement } = wanted;
  return Object.fromEntries(
    Object.entries({ description, ...settings, enforcement }).filter(([, value]) =>
      isManaged(value),
    ),
  );
}

/**
 * The risk of giving a configuration to repositories: that of its stored
 * settings with the declared ones on top, where they can be written.
 */
function reachRisk(
  wanted: SecurityConfigurationPolicy,
  stored: ExistingSecurityConfiguration | undefined,
): Risk {
  const writable = !stored || stored.target_type === 'organization';
  return riskOf({ ...stored?.held, ...(writable ? declaredBody(wanted) : {}) });
}

/** The changes that put configurations in the place of the removed ones. */
interface Replacements {
  written: string[];
  blocked: string[];
}

interface Context {
  observed: OrganizationState;
  declared: readonly SecurityConfigurationPolicy[];
  draft: Draft;
  /** The configurations whose repositories each one waits for, by name. */
  waits: Map<string, string[]>;
}

/** The stored configuration a declaration is about, its current name first. */
function match(
  wanted: SecurityConfigurationPolicy,
  stored: readonly ExistingSecurityConfiguration[],
): ExistingSecurityConfiguration | undefined {
  for (const name of [
    wanted.name,
    ...(wanted.mode === 'absent' ? [] : (wanted.rename_from ?? [])),
  ]) {
    const found = stored.find((configuration) => sameName(configuration.name, name));
    if (found) return found;
  }
  return undefined;
}

function planRemoval(
  wanted: SecurityConfigurationPolicy,
  stored: ExistingSecurityConfiguration | undefined,
  replacements: Replacements,
  { draft }: Context,
): void {
  if (!stored) return;
  const key = `${CONFIGURATIONS_KEY}${wanted.name}`;
  const extra = { operation: 'delete' as const, risk: 'destructive' as const };
  if (stored.target_type !== 'organization') {
    draft(key, stored.name, null, {
      ...extra,
      ...blockedBy(
        'unsupported.enforced',
        `GitHub does not let a ${stored.target_type} one be removed`,
      ),
    });
    return;
  }
  const [refused] = replacements.blocked;
  if (refused !== undefined) {
    draft(key, stored.name, null, {
      ...extra,
      ...blockedBy('dependency.blocked', `it waits for ${refused}, which is blocked`),
    });
    return;
  }
  const waitsFor = replacements.written;
  draft<OrganizationSecurityPayload>(key, stored.name, null, {
    ...extra,
    ...(waitsFor.length > 0 ? { waitsFor } : {}),
    payload: { kind: 'delete', id: stored.id },
  });
}

/** Why the name, the settings and the enforcement of a stored one cannot be written. */
function fixed(stored: ExistingSecurityConfiguration | undefined): Blocked | undefined {
  if (!stored || stored.target_type === 'organization') return undefined;
  return blockedBy(
    'unsupported.enforced',
    `GitHub fixes the settings of this ${stored.target_type} configuration`,
  );
}

/** One change for each setting of a stored configuration that differs. */
function planFields(
  wanted: SecurityConfigurationPolicy,
  stored: ExistingSecurityConfiguration,
  { draft }: Context,
): void {
  const key = `${CONFIGURATIONS_KEY}${wanted.name}.`;
  const refused = fixed(stored);
  const write = (name: string, from: unknown, value: unknown, extra: object): void => {
    draft<OrganizationSecurityPayload>(`${key}${name}`, from, text(value), {
      operation: 'update',
      risk: riskOf({ [name]: value }),
      ...(refused ?? {
        payload: { kind: 'update', id: stored.id, body: { [name]: value } },
      }),
      ...extra,
    });
  };
  if (stored.name !== wanted.name) write('name', stored.name, wanted.name, {});
  for (const [name, value] of Object.entries(declaredBody(wanted))) {
    const held = stored.held[name];
    if (held === undefined) {
      write(name, UNREADABLE, value, {
        payload: undefined,
        ...(refused ?? unanswered(name)),
      });
    } else if (!matches(held, value)) write(name, text(held), value, {});
  }
}

function planCreation(wanted: SecurityConfigurationPolicy, { draft }: Context): void {
  const body = declaredBody(wanted);
  const summary = Object.entries(body)
    .filter(([name]) => name !== 'description')
    .map(([name, value]) => `${name}: ${String(text(value))}`)
    .join('; ');
  draft<OrganizationSecurityPayload>(
    `${CONFIGURATIONS_KEY}${wanted.name}`,
    null,
    summary || 'GitHub defaults',
    {
      operation: 'create',
      risk: riskOf(body),
      payload: { kind: 'create', body: { name: wanted.name, ...body } },
    },
  );
}

/** What a change about an existing or a new configuration names it by. */
interface Target {
  stored: ExistingSecurityConfiguration | undefined;
  /** The key of the change that creates it, when the run does. */
  creation?: string;
}

const addressed = (
  wanted: SecurityConfigurationPolicy,
  { stored, creation }: Target,
): { id?: number; name: string } =>
  stored ? { id: stored.id, name: wanted.name } : { name: creation ? wanted.name : '' };

function planDefault(
  wanted: SecurityConfigurationPolicy,
  target: Target,
  { observed, draft }: Context,
): void {
  const { default_for: kind } = wanted;
  if (!isManaged(kind)) return;
  const key = `${CONFIGURATIONS_KEY}${wanted.name}.default_for`;
  const defaults = observed.securityDefaults;
  if (!defaults) {
    draft(key, UNREADABLE, kind, {
      risk: 'sensitive',
      operation: 'update',
      ...blockedBy('read.incomplete', 'could not read the default configurations'),
    });
    return;
  }
  const current = target.stored ? (defaults[String(target.stored.id)] ?? 'none') : 'none';
  if (current === kind) return;
  draft<OrganizationSecurityPayload>(key, current, kind, {
    risk: kind === 'none' ? 'sensitive' : reachRisk(wanted, target.stored),
    operation: 'update',
    ...(target.creation ? { waitsFor: [target.creation] } : {}),
    payload: { kind: 'default', ...addressed(wanted, target), for: kind },
  });
}

/** Whether one configuration already waits for another, directly or not. */
function awaits(waits: Context['waits'], from: string, on: string): boolean {
  return (waits.get(from) ?? []).some((next) => next === on || awaits(waits, next, on));
}

/** The ids every other declared configuration that can be written asks for. */
function wantedElsewhere(
  wanted: SecurityConfigurationPolicy,
  { observed, declared }: Context,
): Map<number, SecurityConfigurationPolicy> {
  const found = new Map<number, SecurityConfigurationPolicy>();
  for (const other of declared) {
    if (other === wanted || other.mode === 'absent') continue;
    const stored = match(other, observed.securityConfigurations ?? []);
    if (stored?.target_type === 'enterprise') continue;
    for (const name of other.repositories ?? []) {
      const lookup = observed.securityRepositoryIds?.[nameKey(name)];
      if (lookup && !('problem' in lookup)) found.set(lookup.id, other);
    }
  }
  return found;
}

/**
 * The complete list of one configuration. A repository that another declared
 * configuration takes is moved by that one, never detached here. This change
 * waits for that one, unless that one waits for this.
 */
function planAttachment(
  wanted: SecurityConfigurationPolicy,
  target: Target,
  context: Context,
): void {
  const { repositories: names } = wanted;
  if (!names) return;
  const { observed, draft } = context;
  const key = `${CONFIGURATIONS_KEY}${wanted.name}.repositories`;
  const extra = { risk: 'sensitive' as const, operation: 'update' as const };
  const attachments = observed.securityAttachments;
  if (!attachments) {
    draft(key, UNREADABLE, [...names], {
      ...extra,
      ...blockedBy('read.incomplete', 'could not read the attached repositories'),
    });
    return;
  }
  const own = target.stored ? (attachments[String(target.stored.id)] ?? []) : [];
  const attached = own.filter(({ status }) => ATTACHED.has(status));
  const from = target.stored ? attached.map(({ name }) => name) : null;
  const found = resolvedRepositories(names, observed.securityRepositoryIds);
  if ('refused' in found) {
    draft(key, from, [...names], { ...extra, ...found.refused });
    return;
  }

  const attach = found.ids.filter((id) => !attached.some((entry) => entry.id === id));
  const elsewhere = wantedElsewhere(wanted, context);
  const leaving = attached.filter(
    ({ id, status }) => !found.ids.includes(id) && status !== 'enterprise_enforced',
  );
  const detach = leaving.filter(({ id }) => !elsewhere.has(id)).map(({ id }) => id);
  if (attach.length === 0 && leaving.length === 0) return;

  const moved = Object.entries(attachments)
    .filter(([id]) => Number(id) !== target.stored?.id)
    .flatMap(([, entries]) => entries)
    .filter(({ id, status }) => attach.includes(id) && ATTACHED.has(status)).length;
  const moves =
    moved === 0
      ? undefined
      : warnedBy(
          'security-configuration.moves',
          `${moved} ${moved === 1 ? 'repository moves' : 'repositories move'} from another configuration, which replaces what ${moved === 1 ? 'it' : 'they'} had`,
        );
  const takers = [...new Set(leaving.flatMap(({ id }) => elsewhere.get(id)?.name ?? []))].filter(
    (name) => !awaits(context.waits, name, wanted.name),
  );
  context.waits.set(wanted.name, takers);
  const waitsFor = [
    ...(target.creation ? [target.creation] : []),
    ...takers.map((name) => `${CONFIGURATIONS_KEY}${name}.repositories`),
  ];
  draft<OrganizationSecurityPayload>(key, from, [...names], {
    ...extra,
    ...(attach.length > 0 ? { risk: reachRisk(wanted, target.stored) } : {}),
    ...warnedIf(moves),
    ...(waitsFor.length > 0 ? { waitsFor } : {}),
    payload: { kind: 'attach', ...addressed(wanted, target), attach, detach },
  });
}

/** A draft in which every change is refused, since GitHub lets nothing be written. */
const enterpriseOwned =
  (draft: Draft): Draft =>
  (key, from, to, extra) => {
    const { payload: _, waitsFor: __, ...rest } = extra ?? {};
    draft(key, from, to, {
      ...rest,
      ...blockedBy('unsupported.enforced', 'the enterprise owns this configuration'),
    });
  };

function planConfiguration(wanted: SecurityConfigurationPolicy, context: Context): void {
  const { observed, draft } = context;
  const stored = observed.securityConfigurations;
  const key = `${CONFIGURATIONS_KEY}${wanted.name}`;
  if (!stored) {
    draft(key, UNREADABLE, wanted.mode === 'absent' ? null : wanted.name, {
      ...blockedBy('read.incomplete', 'could not read the security configurations'),
      operation: 'update',
      risk: wanted.mode === 'absent' ? 'destructive' : 'sensitive',
    });
    return;
  }
  const current = match(wanted, stored);
  if (current) planFields(wanted, current, context);
  else planCreation(wanted, context);
  const target: Target = { stored: current, ...(current ? {} : { creation: key }) };
  const rest =
    current?.target_type === 'enterprise'
      ? { ...context, draft: enterpriseOwned(context.draft) }
      : context;
  planDefault(wanted, target, rest);
  planAttachment(wanted, target, rest);
}

/**
 * Removals come after every declared configuration, wait for what creates or
 * fills the ones that replace them, and are blocked when any of that is.
 */
function planConfigurations(context: Context): void {
  const replacements: Replacements = { written: [], blocked: [] };
  const counting: Context = {
    ...context,
    draft: (key, from, to, extra) => {
      const replaces =
        extra?.operation === 'create' ||
        key.endsWith('.repositories') ||
        (key.endsWith('.default_for') && to !== 'none');
      if (replaces) replacements[extra?.blocked === undefined ? 'written' : 'blocked'].push(key);
      context.draft(key, from, to, extra);
    },
  };
  for (const wanted of context.declared) {
    if (wanted.mode !== 'absent') planConfiguration(wanted, counting);
  }
  for (const wanted of context.declared) {
    if (wanted.mode !== 'absent') continue;
    const stored = context.observed.securityConfigurations;
    if (!stored) planConfiguration(wanted, context);
    else planRemoval(wanted, match(wanted, stored), replacements, context);
  }
}

function planImmutableReleases(
  declared: NonNullable<OrganizationSecurityPolicy['immutable_releases']>,
  observed: OrganizationState,
  draft: Draft,
): void {
  const { enforced_repositories: enforced, repositories } = declared;
  const held = observed.immutableReleases;
  const key = `${IMMUTABLE_KEY}enforced_repositories`;
  const listed = drafted<OrganizationSecurityPayload>((list) => {
    if (!repositories) return;
    const stored = !held
      ? UNREADABLE
      : held.enforced_repositories === 'selected'
        ? (held.repositories ?? UNREADABLE)
        : null;
    planRepositories<OrganizationSecurityPayload>(
      `${IMMUTABLE_KEY}repositories`,
      repositories,
      stored,
      observed.securityRepositoryIds,
      (ids) => ({ kind: 'immutableRepositories', ids }),
      list,
    );
  });
  if (isManaged(enforced)) {
    if (!held) {
      draft(key, UNREADABLE, enforced, {
        risk: 'sensitive',
        operation: 'update',
        ...blockedBy('read.incomplete', 'could not read the current policy'),
      });
    } else if (held.enforced_repositories !== enforced) {
      /** Selecting repositories whose list cannot be written would select none. */
      const unlisted = listed.find(({ blocked }) => blocked !== undefined);
      draft<OrganizationSecurityPayload>(key, held.enforced_repositories, enforced, {
        risk: 'sensitive',
        operation: 'update',
        ...(enforced === 'selected' && unlisted
          ? blockedBy('dependency.blocked', `it waits for ${unlisted.key}, which is blocked`)
          : { payload: { kind: 'immutable', enforced } }),
      });
    }
  }
  for (const { key: name, from, to, ...extra } of listed) draft(name, from, to, extra);
}

function planPatterns(
  declared: NonNullable<OrganizationSecurityPolicy['push_protection_patterns']>,
  observed: OrganizationState,
  draft: Draft,
): void {
  const patterns = observed.pushPatterns;
  for (const [token, wanted] of Object.entries(declared)) {
    if (!isManaged(wanted)) continue;
    const key = `${PATTERNS_KEY}${token}`;
    const refuse = (from: unknown, blocked: Blocked): void =>
      draft(key, from, wanted, { risk: 'sensitive', operation: 'update', ...blocked });
    if (!patterns) {
      refuse(UNREADABLE, blockedBy('read.incomplete', 'could not read the pattern settings'));
      continue;
    }
    const custom = patterns.provider[token] === undefined;
    const held = custom ? patterns.custom[token] : patterns.provider[token];
    if (!held) {
      refuse(null, blockedBy('reference.not-found', `there is no pattern "${external(token)}"`));
      continue;
    }
    if (held.setting === wanted) continue;
    if (custom && wanted === 'not-set') {
      refuse(
        held.setting ?? null,
        blockedBy('unsupported.value', 'a custom pattern is either enabled or disabled'),
      );
      continue;
    }
    draft<OrganizationSecurityPayload>(key, held.setting ?? null, wanted, {
      risk: 'sensitive',
      operation: 'update',
      payload: { kind: 'pattern', token, custom, setting: wanted },
    });
  }
}

/** Turning a scan on or off reaches every repository that inherits it. */
function planScans(
  declared: NonNullable<OrganizationSecurityPolicy['ai_scan']>,
  observed: OrganizationState,
  draft: Draft,
): void {
  for (const { key, from, to, payload, ...extra } of planAiScan(
    AI_SCAN_KEY,
    declared,
    observed.securityAiScan,
  )) {
    draft<OrganizationSecurityPayload>(key, from, to, {
      ...extra,
      risk: 'sensitive',
      ...(payload ? { payload: { kind: 'aiScan', body: payload } } : {}),
    });
  }
}

export function planOrganizationSecurity(
  declared: OrganizationSecurityPolicy,
  observed: OrganizationState,
): ReturnType<typeof drafted<OrganizationSecurityPayload>> {
  return drafted<OrganizationSecurityPayload>((draft) => {
    planScans(declared.ai_scan ?? {}, observed, draft);
    planConfigurations({
      observed,
      declared: declared.configurations ?? [],
      draft,
      waits: new Map(),
    });
    if (declared.immutable_releases) {
      planImmutableReleases(declared.immutable_releases, observed, draft);
    }
    planPatterns(declared.push_protection_patterns ?? {}, observed, draft);
  });
}
