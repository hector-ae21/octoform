/** Which grants close the difference for organisation roles. */

import { isManaged } from '../../config/resolve.js';
import { entryNamed, findName, includesName, uniqueNames } from '../../core/names.js';
import { holderProblems } from './model.js';
import type { Draft } from '../drafts.js';
import type {
  OrganizationPolicy,
  OrganizationState,
  OwnerKind,
  RoleHolders,
} from '../../types/index.js';

/**
 * Who holds each organisation role.
 *
 * Every one of these is sensitive in both directions. An organisation role
 * carries permissions across the whole organisation, so granting one reaches
 * every repository it owns — the same argument that makes the base permission
 * sensitive — and revoking one takes that reach away.
 *
 * A team granted a role that this run is creating waits for the team, the same
 * way a membership does.
 */
export function planRoles(
  owner: string,
  ownerKind: OwnerKind,
  observed: OrganizationState | undefined,
  policy: OrganizationPolicy,
  actor: string | undefined,
  draft: Draft,
): void {
  const declaredTeams = Object.keys(policy.teams ?? {});

  for (const [role, holders] of Object.entries(policy.roles ?? {})) {
    if (!isManaged(holders)) continue;
    const wanted = holders as RoleHolders;
    const key = (kind: 'users' | 'teams', name: string): string =>
      `organization.roles.${role}.${kind}.${name}`;
    const named: Array<['users' | 'teams', string]> = [
      ...uniqueNames(wanted.users ?? []).map((login): ['users', string] => ['users', login]),
      ...uniqueNames(wanted.teams ?? []).map((slug): ['teams', string] => ['teams', slug]),
    ];

    const refuse = (reason: string): void => {
      if (named.length === 0 && wanted.authoritative) {
        draft(`organization.roles.${role}`, null, 'nobody', { risk: 'sensitive', blocked: reason });
      }
      for (const [kind, name] of named) {
        draft(key(kind, name), null, role, { risk: 'sensitive', blocked: reason });
      }
    };

    if (ownerKind === 'user') {
      refuse(`"${owner}" is a personal account, which has no organisation roles`);
      continue;
    }

    const current = observed?.roles?.[role];
    const problems = holderProblems(wanted, actor, current?.users);
    if (problems.length > 0) {
      refuse(problems.join('; '));
      continue;
    }

    if (observed?.roles === undefined) {
      refuse('could not read the organisation roles');
      continue;
    }

    if (current === undefined) {
      refuse(
        `no organisation role called "${role}", and there is no endpoint that creates one, so this is a name rather than a definition`,
      );
      continue;
    }
    if (current.users === undefined || current.teams === undefined) {
      refuse(`could not read who holds "${role}"`);
      continue;
    }

    for (const [kind, name] of named) {
      const held = kind === 'users' ? current.users : current.teams;
      if (includesName(held, name)) continue;

      const declared = kind === 'teams' ? findName(declaredTeams, name) : undefined;
      const existing = kind === 'teams' ? entryNamed(observed.teams, name)?.[0] : undefined;
      const waitingFor =
        declared !== undefined && existing === undefined ? [`organization.teams.${declared}`] : [];

      draft(key(kind, name), null, role, {
        operation: 'attach',
        risk: 'sensitive',
        waitsFor: waitingFor,
        payload: { role: current.id, kind, name: existing ?? name },
      });
    }

    if (!wanted.authoritative) continue;

    for (const kind of ['users', 'teams'] as const) {
      const declaredNames = kind === 'users' ? (wanted.users ?? []) : (wanted.teams ?? []);
      for (const name of kind === 'users' ? current.users : current.teams) {
        if (includesName(declaredNames, name)) continue;
        draft(key(kind, name), role, null, {
          operation: 'detach',
          risk: 'sensitive',
          payload: { role: current.id, kind, name, remove: true },
          ...(actor === undefined
            ? {
                blocked:
                  'the account this run is authenticated as is unknown, so an authoritative role is not revoked from anybody',
              }
            : {}),
        });
      }
    }
  }
}
