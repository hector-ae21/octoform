/** Branch protection and repository rulesets read back as configuration. */

import { UNREADABLE } from '../../config/sentinels.js';
import { omitting, unreadOmission } from '../adoption.js';
import { declaredRuleset } from '../rules/adopt.js';
import { PROTECTION_KEYS, mergedProtection } from './branch-model.js';
import { listRulesets, readBranchProtection } from './read.js';
import type {
  Adoption,
  AdoptionContexts,
  BranchProtectionPolicy,
  Omission,
  PolicySet,
  RulesetPolicy,
} from '../../types/index.js';

async function rulesetsOf(
  { octokit, owner, repo, teamSlugs }: AdoptionContexts['repository'],
  omitted: Omission[],
): Promise<RulesetPolicy[]> {
  const stored = await listRulesets(octokit, owner, repo.name, omitting(omitted, 'rulesets'), {
    inherited: false,
  });
  if (!stored?.length) return [];
  const teams = stored.some((held) => held.bypass.some((actor) => actor.actor_type === 'Team'))
    ? await teamSlugs()
    : undefined;
  const found: RulesetPolicy[] = [];
  for (const held of [...stored].sort((a, b) => a.name.localeCompare(b.name))) {
    const family = `rulesets.${held.name}`;
    if (stored.filter((other) => other.name === held.name).length > 1) {
      omitted.push({ family, reason: 'more than one ruleset has this name' });
      continue;
    }
    const { ruleset, notes } = declaredRuleset(held, teams);
    omitted.push(...notes.map((reason) => ({ family, reason })));
    if (ruleset) found.push(ruleset);
  }
  return found;
}

/** The classic protection of the default branch, which is the only branch asked about. */
async function protectionOf(
  { octokit, owner, repo }: AdoptionContexts['repository'],
  omitted: Omission[],
): Promise<BranchProtectionPolicy | undefined> {
  const branch = repo.default_branch;
  if (!branch) return undefined;
  const family = `branch_protection.${branch}`;
  const failures = omitted.length;
  const held = await readBranchProtection(
    octokit,
    owner,
    repo.name,
    branch,
    omitting(omitted, family),
  );
  if (held === UNREADABLE) {
    if (omitted.length === failures) omitted.push(unreadOmission(family));
    return undefined;
  }
  if (!held) return undefined;
  const settings = mergedProtection({ branch }, held);
  return {
    branch,
    ...Object.fromEntries(
      PROTECTION_KEYS.flatMap((key) => {
        const value = settings[key];
        const empty = value === undefined || (Array.isArray(value) && value.length === 0);
        return empty ? [] : [[key, value]];
      }),
    ),
  };
}

export async function adoptProtection(
  context: AdoptionContexts['repository'],
): Promise<Adoption<PolicySet>> {
  const omitted: Omission[] = [];
  const rulesets = await rulesetsOf(context, omitted);
  const protection = await protectionOf(context, omitted);
  const policy: PolicySet = {
    ...(protection ? { branch_protection: [protection] } : {}),
    ...(rulesets.length > 0 ? { rulesets } : {}),
  };
  return { ...(Object.keys(policy).length > 0 ? { policy } : {}), omitted };
}
