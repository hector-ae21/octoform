/** Which grants close the difference for organisation roles. */

import { isManaged } from '../../config/resolve.js';
import { entryNamed, findName, includesName, uniqueNames } from '../../core/names.js';
import { holderProblems, roleReach } from './model.js';
import { allOf, blockedBy, blockedIf } from '../diagnostics.js';
import { deletedTeams } from '../teams/model.js';
import type { Draft } from '../drafts.js';
import type {
  Blocked,
  ExistingRole,
  ExistingTeam,
  OrganizationPolicy,
  OrganizationState,
  OwnerKind,
  RoleHolders,
} from '../../types/index.js';

/**
 * Whether anything planned about a role would be refused because the running
 * account depends on a team for it: revoking it from a team, or deleting one.
 */
export function refusedForActor(
  role: ExistingRole,
  actor: string,
  holders: RoleHolders | undefined,
  teams: NonNullable<OrganizationPolicy['teams']>,
  existing: Record<string, ExistingTeam> | undefined,
): boolean {
  const deleted = deletedTeams(teams, existing);
  const revoked = holders?.authoritative
    ? (role.teams ?? []).filter((slug) => !includesName(holders.teams ?? [], slug))
    : [];
  const revocation = revoked.some(
    (slug) => roleReach(role, actor, [slug], [...revoked, ...deleted]) !== undefined,
  );
  return (
    revocation ||
    Object.entries(teams).some(([slug, team]) => {
      const lost = deletedTeams({ [slug]: team }, existing);
      return lost.length > 0 && roleReach(role, actor, lost, deleted) !== undefined;
    })
  );
}

/**
 * Why one authoritative revocation is refused.
 *
 * @param team - The team losing the role, absent when a user is.
 * @param gone - Every team the run takes the role from.
 */
function revocationProblem(
  role: ExistingRole,
  actor: string | undefined,
  team: string | undefined,
  gone: readonly string[],
): Blocked | undefined {
  if (actor === undefined) {
    return blockedBy(
      'guard.actor-unknown',
      'the account this run is authenticated as is unknown, so an authoritative role is not revoked from anybody',
    );
  }
  const reach = team === undefined ? undefined : roleReach(role, actor, [team], gone);
  if (reach === undefined) return undefined;
  return reach === 'needed'
    ? blockedBy(
        'guard.lockout',
        'the account this run is authenticated as holds the role only through teams, this one among them, and nothing that stays gives it, so it may be the permission it needs to grant it back',
      )
    : blockedBy(
        'read.incomplete',
        'could not read whether the account this run is authenticated as depends on this team for the role, so it is not revoked',
      );
}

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

    const refuse = (refused: Blocked): void => {
      if (named.length === 0 && wanted.authoritative) {
        draft(`organization.roles.${role}`, null, 'nobody', { risk: 'sensitive', ...refused });
      }
      for (const [kind, name] of named) {
        draft(key(kind, name), null, role, { risk: 'sensitive', ...refused });
      }
    };

    if (ownerKind === 'user') {
      refuse(
        blockedBy(
          'unsupported.owner-kind',
          `"${owner}" is a personal account, which has no organization roles`,
        ),
      );
      continue;
    }

    const current = entryNamed(observed?.roles, role)?.[1];
    const problems = allOf(holderProblems(wanted, actor, current?.users));
    if (problems) {
      refuse(problems);
      continue;
    }

    if (observed?.roles === undefined) {
      refuse(blockedBy('read.incomplete', 'could not read the organization roles'));
      continue;
    }

    if (current === undefined) {
      refuse(
        blockedBy(
          'reference.not-found',
          `no organization role called "${role}", and there is no endpoint that creates one, so this is a name rather than a definition`,
        ),
      );
      continue;
    }
    if (current.users === undefined || current.teams === undefined) {
      refuse(blockedBy('read.incomplete', `could not read who holds "${role}"`));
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

    const revokedTeams = current.teams.filter((slug) => !includesName(wanted.teams ?? [], slug));
    const gone = [...revokedTeams, ...deletedTeams(policy.teams ?? {}, observed.teams)];
    for (const kind of ['users', 'teams'] as const) {
      const declaredNames = kind === 'users' ? (wanted.users ?? []) : (wanted.teams ?? []);
      for (const name of kind === 'users' ? current.users : current.teams) {
        if (includesName(declaredNames, name)) continue;
        const blocked = revocationProblem(
          current,
          actor,
          kind === 'teams' ? name : undefined,
          gone,
        );
        draft(key(kind, name), role, null, {
          operation: 'detach',
          risk: 'sensitive',
          payload: { role: current.id, kind, name, remove: true },
          ...blockedIf(blocked),
        });
      }
    }
  }
}
