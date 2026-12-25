/** A stored ruleset read back as a declared one. */

import { RULE_KEYS, SWITCH_KEYS } from './rulesets.js';
import type {
  BypassMode,
  CodeScanningRule,
  ExistingRuleset,
  RulesetBypass,
  RulesetPolicy,
  StoredActor,
  WorkflowRequirement,
} from '../../types/index.js';

const MODES: readonly BypassMode[] = ['always', 'pull_request', 'exempt'];

const byName = (first: string, second: string): number => first.localeCompare(second);

/**
 * The bypass list as a policy writes it, or nothing when an actor cannot be
 * written by what the configuration names it with.
 */
function declaredBypass(
  actors: readonly StoredActor[],
  teams: ReadonlyMap<number, string> | undefined,
): RulesetBypass[] | undefined {
  const groups: RulesetBypass[] = [];
  for (const mode of MODES) {
    const held = actors.filter((actor) => actor.bypass_mode === mode);
    if (held.length === 0) continue;
    const slugs: string[] = [];
    const roles: number[] = [];
    let keys = false;
    let owners = false;
    for (const { actor_type: type, actor_id: id } of held) {
      const slug = type === 'Team' && id !== null ? teams?.get(id) : undefined;
      if (slug !== undefined) slugs.push(slug);
      else if (type === 'RepositoryRole' && id !== null && id > 0) roles.push(id);
      else if (type === 'DeployKey') keys = true;
      else if (type === 'OrganizationAdmin') owners = true;
      else return undefined;
    }
    groups.push({
      mode,
      ...(slugs.length > 0 ? { teams: slugs.sort(byName) } : {}),
      ...(roles.length > 0 ? { roles: roles.sort((a, b) => a - b) } : {}),
      ...(keys ? { deploy_keys: true } : {}),
      ...(owners ? { organization_admins: true } : {}),
    });
  }
  return groups.reduce((count, group) => count + groupSize(group), 0) === actors.length
    ? groups
    : undefined;
}

function groupSize(group: RulesetBypass): number {
  return (
    (group.teams?.length ?? 0) +
    (group.roles?.length ?? 0) +
    (group.deploy_keys ? 1 : 0) +
    (group.organization_admins ? 1 : 0)
  );
}

function picked<Value extends object>(value: Value, names: ReadonlyArray<keyof Value>): Value {
  return Object.fromEntries(
    names.flatMap((name) =>
      value[name] === undefined || value[name] === null ? [] : [[name, value[name]]],
    ),
  ) as Value;
}

/** Whether a stored parameter says anything. */
function says(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  return !(Array.isArray(value) && value.length === 0);
}

/**
 * A stored ruleset as a declared one.
 *
 * @param current - The ruleset as read.
 * @param teams - The slug of each team, by id, which a bypass list needs.
 * @returns `ruleset` with what is worth saying about it in `notes`. A ruleset
 *   holding a rule octoform does not model has only `notes`.
 */
export function declaredRuleset(
  current: ExistingRuleset,
  teams: ReadonlyMap<number, string> | undefined,
): { ruleset?: RulesetPolicy; notes: string[] } {
  if (current.unmodelled.length > 0) {
    const types = current.unmodelled.map((rule) => (rule as { type?: string }).type ?? 'unknown');
    return { notes: [`it holds rules octoform does not model (${types.join(', ')})`] };
  }
  const notes: string[] = [];
  const ruleset: Record<string, unknown> = { name: current.name };
  if (current.target === 'push') ruleset['target_pushes'] = true;
  else {
    ruleset[current.target === 'tag' ? 'target_tags' : 'target_branches'] = current.include;
    if (current.exclude.length > 0) ruleset['exclude'] = current.exclude;
  }
  ruleset['enforcement'] = current.enforcement;

  for (const key of RULE_KEYS) {
    const value = current.rules[key];
    if (value === undefined || (value === false && SWITCH_KEYS.includes(key))) continue;
    if (key === 'required_workflows') {
      ruleset[key] = (value as WorkflowRequirement[]).map((workflow) =>
        picked(workflow, ['path', 'repository_id', 'ref', 'sha']),
      );
    } else if (key === 'required_code_scanning') {
      ruleset[key] = (value as CodeScanningRule[]).map((rule) =>
        picked(rule, ['tool', 'alerts_threshold', 'security_alerts_threshold']),
      );
    } else {
      ruleset[key] = value;
    }
  }

  if (current.bypass.length > 0) {
    const bypass = declaredBypass(current.bypass, teams);
    if (bypass) ruleset['bypass'] = bypass;
    else {
      notes.push(
        'its bypass list is left as stored: it names actors this file cannot write by name',
      );
    }
  }
  if (
    Object.values(current.unmodelledParameters ?? {}).some((held) => Object.values(held).some(says))
  ) {
    notes.push('it keeps parameters octoform does not model, which are left as stored');
  }
  if (current.checkBindings?.length) {
    notes.push('its required checks are tied to apps, which the file does not name');
  }
  return { ruleset: ruleset as unknown as RulesetPolicy, notes };
}
