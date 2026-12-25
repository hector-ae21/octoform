/** Which changes close the difference between the declared and the stored configuration. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { nameKey } from '../../core/names.js';
import { external } from '../../report/format.js';
import { blockedBy } from '../diagnostics.js';
import { drafted } from '../drafts.js';
import { DEPENDABOT_SECRETS, planOrganizationSecrets } from '../organization-secrets.js';
import { namesOf, planRepositories } from '../selected-repositories.js';
import type { OrganizationDependabotPayload } from './apply.js';
import type { Draft } from '../drafts.js';
import type { OrganizationDependabotPolicy, OrganizationState } from '../../types/index.js';

const KEY = 'organization.dependabot.';

export function planOrganizationDependabot(
  declared: OrganizationDependabotPolicy,
  observed: OrganizationState,
): ReturnType<typeof drafted<OrganizationDependabotPayload>> {
  return drafted<OrganizationDependabotPayload>((draft) => {
    planDefaultLevel(declared, observed, draft);
    planAccess(declared, observed, draft);
    planOrganizationSecrets(
      declared.secrets,
      observed.dependabotSecrets,
      observed.dependabotRepositoryIds,
      DEPENDABOT_SECRETS,
      draft,
    );
  });
}

function planDefaultLevel(
  { default_level: wanted }: OrganizationDependabotPolicy,
  observed: OrganizationState,
  draft: Draft,
): void {
  if (!isManaged(wanted)) return;
  const key = `${KEY}default_level`;
  const access = observed.dependabotAccess;
  if (!access) {
    draft(key, UNREADABLE, wanted, {
      risk: 'sensitive',
      operation: 'update',
      ...blockedBy('read.incomplete', 'could not read the current value'),
    });
    return;
  }
  const current = access.default_level;
  if (current === wanted) return;
  draft<OrganizationDependabotPayload>(key, current, wanted, {
    risk: 'sensitive',
    operation: current === null ? 'create' : 'update',
    payload: { kind: 'defaultLevel', level: wanted },
  });
}

/** One change that adds and removes what differs from the complete list. */
function planAccess(
  { repositories: names }: OrganizationDependabotPolicy,
  observed: OrganizationState,
  draft: Draft,
): void {
  if (!names) return;
  const stored = observed.dependabotAccess?.repositories;
  const held = (stored ?? []).map(({ id }) => id);
  const open = names.filter((name) => {
    const found = observed.dependabotRepositoryIds?.[nameKey(name)];
    return found !== undefined && 'id' in found && found.public === true;
  });
  if (stored && open.length > 0) {
    draft(`${KEY}repositories`, namesOf(stored), [...names], {
      risk: 'sensitive',
      operation: 'update',
      ...blockedBy(
        'unsupported.visibility',
        `Dependabot can already read public repositories, so leave out ${open.map((name) => `"${external(name)}"`).join(', ')}`,
      ),
    });
    return;
  }
  planRepositories<OrganizationDependabotPayload>(
    `${KEY}repositories`,
    names,
    stored ?? UNREADABLE,
    observed.dependabotRepositoryIds,
    (ids) => ({
      kind: 'access',
      add: ids.filter((id) => !held.includes(id)),
      remove: held.filter((id) => !ids.includes(id)),
    }),
    draft,
  );
}
