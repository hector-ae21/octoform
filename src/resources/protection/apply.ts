/** Sending classic protection and repository rulesets. */

import { protectionBody } from '../../core/branch-protection.js';
import { restoreContext } from '../../core/identity.js';
import { rulesetBody } from '../../core/rulesets.js';
import type { RuleContext } from '../../core/rulesets.js';
import type {
  BranchProtectionPolicy,
  ExistingBranchProtection,
  ExistingRuleset,
  ResourceScopes,
  RulesetPolicy,
  StoredRuleContext,
} from '../../types/index.js';

/** What a change of classic protection carries. */
export interface BranchPayload {
  protection: BranchProtectionPolicy;
  existing?: ExistingBranchProtection | null;
}

/** What a change of a ruleset carries. */
export interface RulesetPayload {
  ruleset: RulesetPolicy;
  id?: number;
  existing?: ExistingRuleset;
  context?: RuleContext | StoredRuleContext;
}

type Context = ResourceScopes['repository']['write'];

/** Put the declared protection on one branch. */
export async function sendBranchProtection(
  { octokit, owner, repo }: Context,
  payload: BranchPayload | undefined,
): Promise<void> {
  if (!payload) throw new Error('no protection to apply');
  const route: string = 'PUT /repos/{owner}/{repo}/branches/{branch}/protection';
  await octokit.request(route, {
    owner,
    repo: repo,
    branch: payload.protection.branch,
    ...protectionBody(payload.protection, payload.existing),
  });
  /**
   * Required signatures is the one protection with an endpoint of its
   * own, and it is left alone unless the policy says something: sending
   * a `DELETE` for an undeclared key would turn silence into a removal.
   */
  const signatures = payload.protection.require_signatures;
  if (signatures === undefined) return;
  await octokit.request(
    `${signatures ? 'POST' : 'DELETE'} /repos/{owner}/{repo}/branches/{branch}/protection/required_signatures`,
    { owner, repo: repo, branch: payload.protection.branch },
  );
}

/** Create or replace one ruleset. */
export async function sendRuleset(
  { octokit, owner, repo }: Context,
  payload: RulesetPayload | undefined,
): Promise<void> {
  if (!payload) throw new Error('no ruleset to apply');
  const context = restoreContext(payload.ruleset, payload.context);
  const body = rulesetBody(payload.ruleset, payload.existing, context);
  const route: string =
    payload.id === undefined
      ? 'POST /repos/{owner}/{repo}/rulesets'
      : 'PUT /repos/{owner}/{repo}/rulesets/{ruleset_id}';
  await octokit.request(route, {
    owner,
    repo: repo,
    ...(payload.id === undefined ? {} : { ruleset_id: payload.id }),
    ...body,
  });
}
