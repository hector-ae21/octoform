/** The rulesets of an organization read back as configuration. */

import { omitting, stated } from '../adoption.js';
import { declaredRuleset } from '../rules/adopt.js';
import { readOrganizationRulesets } from './read.js';
import type {
  Adoption,
  AdoptionContexts,
  Omission,
  OrganizationPolicy,
  OrganizationRulesetPolicy,
  RulesetRepositories,
} from '../../types/index.js';

/** The selection of repositories, or nothing when the configuration cannot write it. */
export function writtenSelection(
  held: RulesetRepositories | undefined,
): RulesetRepositories | undefined {
  if (held === undefined) return undefined;
  const { include, exclude, properties, exclude_properties, protected: locked } = held;
  if (properties !== undefined || exclude_properties !== undefined) {
    if (!properties?.length && !exclude_properties?.length) return undefined;
    return stated({ properties, exclude_properties });
  }
  if (!include?.length) return undefined;
  return { ...stated({ include, exclude }), ...(locked === true ? { protected: true } : {}) };
}

export async function adoptOrganizationRulesets({
  octokit,
  owner,
  teamSlugs,
}: AdoptionContexts['organization']): Promise<Adoption<OrganizationPolicy>> {
  const omitted: Omission[] = [];
  const stored = await readOrganizationRulesets(
    octokit,
    owner,
    omitting(omitted, 'organization.rulesets'),
  );
  if (!stored?.length) return { omitted };
  const teams = stored.some((held) => held.bypass.some((actor) => actor.actor_type === 'Team'))
    ? await teamSlugs()
    : undefined;

  const rulesets: OrganizationRulesetPolicy[] = [];
  for (const held of [...stored].sort((a, b) => a.name.localeCompare(b.name))) {
    const family = `organization.rulesets.${held.name}`;
    const omit = (reason: string): void => {
      omitted.push({ family, reason });
    };
    if (stored.filter((other) => other.name === held.name).length > 1) {
      omit('more than one ruleset has this name');
      continue;
    }
    const { ruleset, notes } = declaredRuleset(held, teams);
    notes.forEach(omit);
    if (!ruleset) continue;
    const repositories = writtenSelection(held.repositories);
    if (repositories) rulesets.push({ ...ruleset, repositories });
    else omit('it selects repositories in a way the configuration cannot write');
  }

  return { ...(rulesets.length > 0 ? { policy: { rulesets } } : {}), omitted };
}
