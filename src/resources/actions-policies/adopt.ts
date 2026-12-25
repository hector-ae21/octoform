/** The Actions policies of one scope read back as configuration. */

import { omitting } from '../adoption.js';
import { readActionsPolicies } from './read.js';
import type { PolicyScope } from './read.js';
import type {
  ActionsPolicyActors,
  ActionsPolicyEvent,
  ActionsProtectionPolicy,
  ExistingActionsPolicy,
  Omission,
  StoredActionsActor,
} from '../../types/index.js';

/** A declared policy, or why the stored one cannot be written. */
type Completed<P> = { policy: P } | { reason: string };

/**
 * The actors as a policy writes them, or nothing when one has no name the file
 * can use.
 */
function declaredActors(
  actors: readonly StoredActionsActor[],
  teams: ReadonlyMap<number, string> | undefined,
): ActionsPolicyActors | undefined {
  const slugs: string[] = [];
  const roles: number[] = [];
  for (const { type, id } of actors) {
    const slug = type === 'Team' ? teams?.get(id) : undefined;
    if (slug !== undefined) slugs.push(slug);
    else if (type === 'RepositoryRole' && id > 0) roles.push(id);
    else return undefined;
  }
  return {
    ...(slugs.length > 0 ? { teams: slugs.sort((a, b) => a.localeCompare(b)) } : {}),
    ...(roles.length > 0 ? { roles: roles.sort((a, b) => a - b) } : {}),
  };
}

function parametersOf<Value>(
  current: ExistingActionsPolicy,
  type: string,
  name: string,
): Value[] | undefined {
  const rule = current.rules.find((held) => held.type === type);
  return rule && ((rule.parameters?.[name] as Value[] | undefined) ?? []);
}

/**
 * A stored policy as a declared one. An empty list of events or actors is
 * written, since it allows none.
 */
function declaredPolicy(
  current: ExistingActionsPolicy,
  teams: ReadonlyMap<number, string> | undefined,
): { policy: ActionsProtectionPolicy; notes: string[] } {
  const notes: string[] = [];
  const { include, exclude } = current.workflows;
  const everything = include.length === 1 && include[0] === '~ALL' && exclude.length === 0;
  const events = parametersOf<ActionsPolicyEvent>(
    current,
    'restrict_action_events',
    'allowed_events',
  );
  const stored = parametersOf<StoredActionsActor>(
    current,
    'restrict_actions_actors',
    'allowed_actors',
  );
  const actors = stored && declaredActors(stored, teams);
  if (stored && !actors) {
    notes.push(
      'its allowed actors are left as stored: it names actors this file cannot write by name',
    );
  }
  const modelled = new Set([
    'restrict_action_events',
    'restrict_actions_actors',
    'require_lockfile',
  ]);
  const unmodelled = current.rules.map(({ type }) => type).filter((type) => !modelled.has(type));
  if (unmodelled.length > 0) {
    notes.push(`it holds rules octoform does not model (${unmodelled.join(', ')})`);
  }
  return {
    policy: {
      name: current.name,
      enforcement: current.enforcement,
      ...(everything ? {} : { workflows: include }),
      ...(everything || exclude.length === 0 ? {} : { exclude_workflows: exclude }),
      ...(events ? { allowed_events: events } : {}),
      ...(actors ? { allowed_actors: actors } : {}),
      ...(current.rules.some(({ type }) => type === 'require_lockfile')
        ? { require_lockfile: true }
        : {}),
    },
    notes,
  };
}

/**
 * Every policy of one scope as declared ones, in the order of their names.
 *
 * @param family - The policy key, `actions_policies` or
 *   `organization.actions_policies`.
 * @param teamSlugs - The slug of each team, by id.
 * @param complete - What the scope adds to a policy, or why it cannot.
 */
export async function adoptActionsPolicies<P extends ActionsProtectionPolicy>(
  octokit: Parameters<typeof readActionsPolicies>[0],
  scope: PolicyScope,
  family: string,
  teamSlugs: () => Promise<ReadonlyMap<number, string> | undefined>,
  complete: (policy: ActionsProtectionPolicy, current: ExistingActionsPolicy) => Completed<P>,
): Promise<{ policies: P[]; omitted: Omission[] }> {
  const omitted: Omission[] = [];
  const stored = await readActionsPolicies(octokit, scope, undefined, omitting(omitted, family));
  if (!stored?.length) return { policies: [], omitted };
  const namesTeams = stored.some((held) =>
    parametersOf<StoredActionsActor>(held, 'restrict_actions_actors', 'allowed_actors')?.some(
      ({ type }) => type === 'Team',
    ),
  );
  const teams = namesTeams ? await teamSlugs() : undefined;

  const policies: P[] = [];
  for (const held of [...stored].sort((a, b) => a.name.localeCompare(b.name))) {
    const omit = (reason: string): void => {
      omitted.push({ family: `${family}.${held.name}`, reason });
    };
    if (stored.filter((other) => other.name === held.name).length > 1) {
      omit('more than one policy has this name');
      continue;
    }
    const { policy, notes } = declaredPolicy(held, teams);
    const completed = complete(policy, held);
    if ('reason' in completed) omit(completed.reason);
    else {
      notes.forEach(omit);
      policies.push(completed.policy);
    }
  }
  return { policies, omitted };
}
