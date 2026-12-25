/** Sending the Dependabot configuration of a repository. */

import { unmadeInRepository } from '../refusals.js';
import { secretSender } from '../secrets.js';
import type { ChangeOutcome, PlannedChange, ResourceScopes } from '../../types/index.js';

/** Where a change to a repository's Dependabot secrets is written. */
export interface DependabotPayload {
  path: string;
  secret: string;
}

/** One request for each secret. */
export async function applyDependabot(
  { octokit, owner, repo }: ResourceScopes['repository']['write'],
  changes: ReadonlyArray<PlannedChange<DependabotPayload>>,
): Promise<ChangeOutcome[]> {
  const send = secretSender(octokit);
  const outcomes: ChangeOutcome[] = [];
  for (const change of changes) {
    const { id, payload } = change;
    try {
      if (!payload) throw new Error('no Dependabot secret to change');
      await send(payload.path, { owner, repo }, change, payload.secret);
      outcomes.push({ id, outcome: 'applied' });
    } catch (error) {
      outcomes.push({ id, ...unmadeInRepository(error) });
    }
  }
  return outcomes;
}
