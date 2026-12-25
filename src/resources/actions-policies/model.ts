/**
 * Translation between a declared Actions policy and the shape GitHub stores.
 *
 * An update keeps what the policy does not declare: the rules list is replaced
 * as a whole, so every stored rule the declaration says nothing about is sent
 * back, including those of a type octoform does not know.
 */

import { nameKey } from '../../core/names.js';
import { identityKey } from '../rules/identity.js';
import { readRepositories } from '../rules/rulesets.js';
import type {
  ActionsProtectionPolicy,
  ExistingActionsPolicy,
  Resolution,
  Resolvable,
  StoredActionsActor,
  StoredActionsRule,
} from '../../types/index.js';

const EVENTS_RULE = 'restrict_action_events';
const ACTORS_RULE = 'restrict_actions_actors';
const LOCKFILE_RULE = 'require_lockfile';

/** The rule types a policy can declare. */
const MANAGED_RULES: ReadonlySet<string> = new Set([EVENTS_RULE, ACTORS_RULE, LOCKFILE_RULE]);

/** The kind of name each stored actor type is looked up as. */
const ACTOR_KIND: Readonly<Record<string, Resolvable['kind']>> = {
  User: 'user',
  Bot: 'user',
  Team: 'team',
  App: 'app',
};

/** One actor a policy named, before its name became a number. */
interface DeclaredActor {
  type: 'User' | 'Bot' | 'Team' | 'App' | 'RepositoryRole';
  resolvable?: Resolvable;
  id?: number;
}

/** The parts of a policy a report prints. */
interface View {
  enforcement: string;
  workflows: { include: readonly string[]; exclude: readonly string[] };
  events?: readonly string[] | undefined;
  actors?: readonly string[] | undefined;
  lockfile: boolean;
  unmanaged: readonly string[];
}

/** A stored policy as GitHub answers it, reduced to what is read from it. */
export function readActionsPolicy(raw: {
  id: number;
  name: string;
  enforcement: ExistingActionsPolicy['enforcement'];
  conditions?:
    | (NonNullable<Parameters<typeof readRepositories>[0]> & {
        workflow_path?: { include?: string[]; exclude?: string[] };
        repository_id?: { repository_ids?: number[] };
      })
    | null;
  rules?: StoredActionsRule[] | null;
}): ExistingActionsPolicy {
  const path = raw.conditions?.workflow_path;
  const repositories = readRepositories(raw.conditions ?? undefined);
  const ids = raw.conditions?.repository_id?.repository_ids;
  return {
    id: raw.id,
    name: raw.name,
    enforcement: raw.enforcement,
    workflows: { include: path?.include ?? ['~ALL'], exclude: path?.exclude ?? [] },
    ...(repositories === undefined ? {} : { repositories }),
    ...(ids === undefined ? {} : { repositoryIds: ids }),
    rules: (raw.rules ?? []).map(({ type, parameters }) => ({
      type,
      ...(parameters === undefined ? {} : { parameters }),
    })),
  };
}

/** Every name the actors of these policies have to be looked up by. */
export function actorNames(policies: readonly ActionsProtectionPolicy[]): Resolvable[] {
  const found = new Map<string, Resolvable>();
  for (const policy of policies) {
    for (const { resolvable } of declaredActors(policy)) {
      if (resolvable) found.set(identityKey(resolvable), resolvable);
    }
  }
  return [...found.values()];
}

/** The workflow paths a policy would leave on GitHub, or `undefined` when it declares none. */
export function workflowPaths(
  policy: ActionsProtectionPolicy,
  existing: ExistingActionsPolicy | undefined,
): { include: string[]; exclude: string[] } | undefined {
  if (policy.workflows === undefined && policy.exclude_workflows === undefined) return undefined;
  return {
    include: policy.workflows ?? existing?.workflows.include ?? ['~ALL'],
    exclude: policy.exclude_workflows ?? existing?.workflows.exclude ?? [],
  };
}

/** Whether the stored policy already says everything the declared one does. */
export function samePolicy(
  current: ExistingActionsPolicy,
  policy: ActionsProtectionPolicy,
  resolution: Resolution,
): boolean {
  const { enforcement, workflows, exclude_workflows: excluded } = policy;
  if (enforcement !== undefined && enforcement !== current.enforcement) return false;
  if (workflows !== undefined && !sameSet(current.workflows.include, workflows)) return false;
  if (excluded !== undefined && !sameSet(current.workflows.exclude, excluded)) return false;
  if (policy.allowed_events !== undefined) {
    const events = storedEvents(current.rules);
    if (events === undefined || !sameSet(events, policy.allowed_events)) return false;
  }
  if (policy.allowed_actors !== undefined) {
    const held = storedActors(current.rules);
    const wanted = wantedActors(policy, resolution);
    if (held === undefined || wanted === undefined) return false;
    if (!sameSet(held.map(actorSignature), wanted.map(actorSignature))) return false;
  }
  return (
    policy.require_lockfile === undefined || policy.require_lockfile === hasLockfile(current.rules)
  );
}

/**
 * The body that creates or updates a policy.
 *
 * `rules` is left out when the policy declares none, so an update keeps the
 * stored list.
 *
 * @throws Error when a declared actor has no id.
 */
export function policyBody(
  policy: ActionsProtectionPolicy,
  existing: ExistingActionsPolicy | undefined,
  resolution: Resolution,
): Record<string, unknown> {
  const paths = workflowPaths(policy, existing);
  const rules = mergedRules(policy, existing, resolution);
  return {
    name: policy.name,
    enforcement: policy.enforcement ?? existing?.enforcement ?? 'active',
    ...(paths === undefined ? {} : { conditions: { workflow_path: paths } }),
    ...(rules === undefined ? {} : { rules }),
  };
}

/** A declared policy in one line, naming every actor the way the policy does. */
export function describeDeclared(policy: ActionsProtectionPolicy): string {
  return describeView({
    enforcement: policy.enforcement ?? 'active',
    workflows: workflowPaths(policy, undefined) ?? { include: ['~ALL'], exclude: [] },
    events: policy.allowed_events,
    actors: policy.allowed_actors && declaredLabels(policy),
    lockfile: policy.require_lockfile === true,
    unmanaged: [],
  });
}

/** A stored policy in one line, with the names the policy used where they match. */
export function describeExisting(current: ExistingActionsPolicy, resolution: Resolution): string {
  const actors = storedActors(current.rules);
  return describeView({
    enforcement: current.enforcement,
    workflows: current.workflows,
    events: storedEvents(current.rules),
    actors: actors && storedLabels(actors, resolution),
    lockfile: hasLockfile(current.rules),
    unmanaged: unmanagedTypes(current.rules),
  });
}

/** What a stored policy says after the declared one is applied to it. */
export function describeUpdated(
  policy: ActionsProtectionPolicy,
  current: ExistingActionsPolicy,
  resolution: Resolution,
): string {
  const held = storedActors(current.rules);
  return describeView({
    enforcement: policy.enforcement ?? current.enforcement,
    workflows: workflowPaths(policy, current) ?? current.workflows,
    events: policy.allowed_events ?? storedEvents(current.rules),
    actors: policy.allowed_actors ? declaredLabels(policy) : held && storedLabels(held, resolution),
    lockfile: policy.require_lockfile ?? hasLockfile(current.rules),
    unmanaged: unmanagedTypes(current.rules),
  });
}

function declaredActors(policy: ActionsProtectionPolicy): DeclaredActor[] {
  const { users = [], teams = [], apps = [], roles = [] } = policy.allowed_actors ?? {};
  return [
    ...users.map((name): DeclaredActor => ({
      type: nameKey(name).endsWith('[bot]') ? 'Bot' : 'User',
      resolvable: { kind: 'user', name },
    })),
    ...teams.map((name): DeclaredActor => ({ type: 'Team', resolvable: { kind: 'team', name } })),
    ...apps.map((name): DeclaredActor => ({ type: 'App', resolvable: { kind: 'app', name } })),
    ...roles.map((id): DeclaredActor => ({ type: 'RepositoryRole', id })),
  ];
}

/** The declared actors with their ids, or `undefined` while one has none. */
function wantedActors(
  policy: ActionsProtectionPolicy,
  resolution: Resolution,
): StoredActionsActor[] | undefined {
  const actors: StoredActionsActor[] = [];
  for (const { type, id, resolvable } of declaredActors(policy)) {
    const resolved = id ?? (resolvable && resolution.get(identityKey(resolvable)));
    if (typeof resolved !== 'number') return undefined;
    actors.push({ id: resolved, type });
  }
  return actors;
}

function mergedRules(
  policy: ActionsProtectionPolicy,
  existing: ExistingActionsPolicy | undefined,
  resolution: Resolution,
): StoredActionsRule[] | undefined {
  const { allowed_events: events, allowed_actors, require_lockfile: lockfile } = policy;
  if (events === undefined && allowed_actors === undefined && lockfile === undefined) {
    return undefined;
  }
  const rules = [...(existing?.rules ?? [])];
  const put = (type: string, parameters?: Record<string, unknown>): void => {
    const at = rules.findIndex((rule) => rule.type === type);
    const held = rules[at]?.parameters;
    const rule = {
      type,
      ...(parameters === undefined ? {} : { parameters: { ...held, ...parameters } }),
    };
    if (at < 0) rules.push(rule);
    else rules[at] = rule;
  };

  if (events !== undefined) put(EVENTS_RULE, { allowed_events: events });
  if (allowed_actors !== undefined) {
    const actors = wantedActors(policy, resolution);
    if (actors === undefined) throw new Error('nothing was sent: an actor has no resolved id');
    put(ACTORS_RULE, { allowed_actors: actors });
  }
  if (lockfile === true) put(LOCKFILE_RULE);
  return lockfile === false ? rules.filter(({ type }) => type !== LOCKFILE_RULE) : rules;
}

function storedEvents(rules: readonly StoredActionsRule[]): string[] | undefined {
  const rule = rules.find(({ type }) => type === EVENTS_RULE);
  return rule && ((rule.parameters?.['allowed_events'] as string[] | undefined) ?? []);
}

function storedActors(rules: readonly StoredActionsRule[]): StoredActionsActor[] | undefined {
  const rule = rules.find(({ type }) => type === ACTORS_RULE);
  return rule && ((rule.parameters?.['allowed_actors'] as StoredActionsActor[] | undefined) ?? []);
}

function hasLockfile(rules: readonly StoredActionsRule[]): boolean {
  return rules.some(({ type }) => type === LOCKFILE_RULE);
}

function unmanagedTypes(rules: readonly StoredActionsRule[]): string[] {
  return rules.map(({ type }) => type).filter((type) => !MANAGED_RULES.has(type));
}

function declaredLabels(policy: ActionsProtectionPolicy): string[] {
  return declaredActors(policy).map(({ type, id, resolvable }) =>
    resolvable ? identityKey(resolvable) : `${type} ${String(id)}`,
  );
}

function storedLabels(actors: readonly StoredActionsActor[], resolution: Resolution): string[] {
  const names = new Map<string, string>();
  for (const [key, id] of resolution) {
    if (typeof id === 'number') names.set(`${key.split(':')[0] ?? ''}:${String(id)}`, key);
  }
  return actors.map(
    ({ type, id }) =>
      names.get(`${ACTOR_KIND[type] ?? ''}:${String(id)}`) ?? `${type} ${String(id)}`,
  );
}

function describeView(view: View): string {
  const { include, exclude } = view.workflows;
  const paths = `workflows ${include.length > 0 ? include.join(', ') : '~ALL'}`;
  const parts = [
    view.enforcement,
    exclude.length > 0 ? `${paths} except ${exclude.join(', ')}` : paths,
  ];
  if (view.events) {
    parts.push(view.events.length > 0 ? `events: ${view.events.join(', ')}` : 'no events');
  }
  if (view.actors) {
    parts.push(`actors: ${view.actors.length > 0 ? view.actors.join(', ') : 'nobody'}`);
  }
  if (view.lockfile) parts.push('lockfile required');
  if (view.unmanaged.length > 0) parts.push(`unmanaged rules kept: ${view.unmanaged.join(', ')}`);
  return parts.join('; ');
}

function actorSignature({ type, id }: StoredActionsActor): string {
  return `${type}:${String(id)}`;
}

function sameSet(current: readonly string[], wanted: readonly string[]): boolean {
  const held = [...current].sort();
  const sorted = [...wanted].sort();
  return held.length === sorted.length && held.every((value, index) => value === sorted[index]);
}
