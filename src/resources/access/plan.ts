/** Which grants close the difference between the declared access and the stored one. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { REVOKED, canonicalLevel, isBuiltIn, lowersLevel, sameLevel } from './levels.js';
import { entryNamed, sameName } from '../../core/names.js';
import { blockedBy } from '../diagnostics.js';
import type {
  AccessPolicy,
  Blocked,
  ChangeProposal,
  PlanOptions,
  RepoStructure,
  TeamReach,
} from '../../types/index.js';

export function planCollaborators(
  declared: NonNullable<AccessPolicy['users']>,
  current: RepoStructure['collaborators'],
  invitations: RepoStructure['invitations'],
  options: PlanOptions,
  changes: ChangeProposal[],
): void {
  for (const [name, wanted] of Object.entries(declared)) {
    if (!isManaged(wanted)) continue;
    const collaborator = entryNamed(current, name);
    const listed = entryNamed(invitations, name);
    /** An expired invitation offers nothing, so it counts as none at all. */
    const expired = listed?.[1].expired ? listed[1] : undefined;
    const invitation = expired ? undefined : listed;
    const login = collaborator?.[0] ?? invitation?.[0] ?? name;
    const key = `access.users.${login}`;

    if (current === undefined || invitations === undefined) {
      changes.push({
        key,
        from: UNREADABLE,
        to: wanted,
        ...blockedBy('read.incomplete', 'could not read who already has access'),
      });
      continue;
    }

    const held = collaborator?.[1];
    const invited = invitation?.[1];

    if (held === UNREADABLE) {
      changes.push({
        key,
        from: UNREADABLE,
        to: wanted,
        ...blockedBy('read.incomplete', `could not read the level "${login}" holds`),
      });
      continue;
    }

    /**
     * A personal repository has one level of collaborator and no way to name
     * another: GitHub documents the permission field as valid on
     * organisation-owned repositories only.
     */
    if (options.ownerKind === 'user' && wanted !== REVOKED && canonicalLevel(wanted) !== 'write') {
      changes.push({
        key,
        from: held ?? null,
        to: wanted,
        ...blockedBy(
          'unsupported.owner-kind',
          'a personal repository grants collaborators write access and nothing else, so no other level can be asked for',
        ),
      });
      continue;
    }

    if (held === 'admin' && !sameLevel(held, wanted)) {
      const blocked =
        options.actor === undefined
          ? blockedBy(
              'guard.actor-unknown',
              'the account this run is authenticated as is unknown, so nobody has admin access removed or lowered',
            )
          : sameName(options.actor, login)
            ? blockedBy(
                'guard.lockout',
                'this is the account octoform is authenticated as, and removing or lowering its own admin access would lock the run out of the repository',
              )
            : undefined;
      if (blocked !== undefined) {
        changes.push({ key, from: held, to: wanted, ...blocked });
        continue;
      }
    }

    if (wanted === REVOKED) {
      if (held === undefined && invited === undefined) continue;
      changes.push({
        key,
        from: held ?? `invited as ${invited?.level ?? ''}`,
        to: wanted,
        payload: { login, level: wanted, ...(invited ? { invitation: invited.id } : {}) },
      });
      continue;
    }

    if (held !== undefined) {
      if (sameLevel(held, wanted)) continue;
      changes.push({
        key,
        from: held,
        to: canonicalLevel(wanted),
        payload: { login, level: wanted },
      });
      continue;
    }

    /**
     * An invitation already offering the right level is the whole reason these
     * are read. Treating a pending invitation as "no access" would make every
     * run plan the same invitation again, and the plan would never converge on
     * a repository whose invitee has simply not answered yet.
     */
    if (invited !== undefined) {
      if (sameLevel(invited.level, wanted)) continue;
      if (!isBuiltIn(wanted)) {
        changes.push({
          key,
          from: `invited as ${invited.level}`,
          to: wanted,
          ...blockedBy(
            'conflict.state',
            'an invitation can only be amended to one of the built-in levels, so this one has to be answered or withdrawn before a custom role can be granted',
          ),
        });
        continue;
      }
      changes.push({
        key,
        from: `invited as ${invited.level}`,
        to: canonicalLevel(wanted),
        payload: { login, level: wanted, invitation: invited.id },
      });
      continue;
    }

    changes.push({
      key,
      from: expired ? `expired invitation as ${expired.level}` : null,
      to: canonicalLevel(wanted),
      payload: { login, level: wanted, ...(expired ? { expired: expired.id } : {}) },
    });
  }
}

/**
 * The declared teams this run takes admin access from: those whose level gives
 * it and that are removed or set to another one. A level that does not come
 * from the repository cannot be removed or lowered, so it is never taken.
 *
 * @param admins - The slugs of the teams whose level gives admin access.
 * @param inherited - The source of each level not granted on the repository.
 */
export function teamsCostingReach(
  declared: NonNullable<AccessPolicy['teams']>,
  current: NonNullable<RepoStructure['teamAccess']>,
  admins: readonly string[],
  inherited: NonNullable<RepoStructure['inheritedTeamAccess']> = {},
): string[] {
  return Object.entries(declared).flatMap(([name, wanted]) => {
    const [slug, held] = entryNamed(current, name) ?? [];
    if (slug === undefined || !isManaged(wanted) || !admins.includes(slug)) return [];
    if (typeof held !== 'string' || sameLevel(held, wanted)) return [];
    if (inherited[slug] !== undefined && lowersLevel(held, wanted)) return [];
    return canonicalLevel(wanted) === 'admin' ? [] : [slug];
  });
}

/** Why a team is left as it is, when the running account may depend on it. */
function reachProblem(
  actor: string | undefined,
  reach: TeamReach | undefined,
): Blocked | undefined {
  if (actor === undefined) {
    return blockedBy(
      'guard.actor-unknown',
      'the account this run is authenticated as is unknown, so no team has admin access removed or lowered',
    );
  }
  if (reach === 'spare') return undefined;
  return reach === 'needed'
    ? blockedBy(
        'guard.lockout',
        'the account octoform is authenticated as is a member of this team, is not an organization owner and has no other admin access, so removing or lowering the team could lock the run out of the repository',
      )
    : blockedBy(
        'read.incomplete',
        'could not read whether the account octoform is authenticated as depends on this team for admin access, so it is neither removed nor lowered',
      );
}

/** Why a level that does not come from the repository is left as it is. */
function inheritedProblem(
  slug: string,
  level: string,
  source: 'organization' | 'enterprise',
): Blocked {
  const [through, instead] =
    source === 'enterprise'
      ? ['the enterprise', 'Change it in the enterprise instead']
      : ['an organization role', 'Change the role instead'];
  return blockedBy(
    'conflict.state',
    `the team "${slug}" has ${level} access through ${through}, not through this repository, so it cannot be removed or lowered here. ${instead}`,
  );
}

export function planTeamAccess(
  declared: NonNullable<AccessPolicy['teams']>,
  current: RepoStructure['teamAccess'],
  reach: RepoStructure['teamReach'],
  inherited: RepoStructure['inheritedTeamAccess'],
  options: PlanOptions,
  changes: ChangeProposal[],
): void {
  for (const [name, wanted] of Object.entries(declared)) {
    if (!isManaged(wanted)) continue;
    const team = entryNamed(current, name);
    const slug = team?.[0] ?? name;
    const key = `access.teams.${slug}`;

    if (options.ownerKind === 'user') {
      changes.push({
        key,
        from: null,
        to: wanted,
        ...blockedBy(
          'unsupported.owner-kind',
          `there are no teams on a personal repository, so "${slug}" cannot be granted access`,
        ),
      });
      continue;
    }

    if (current === undefined) {
      changes.push({
        key,
        from: UNREADABLE,
        to: wanted,
        ...blockedBy('read.incomplete', 'could not read which teams have access'),
      });
      continue;
    }

    const held = team?.[1];
    if (held === UNREADABLE) {
      changes.push({
        key,
        from: UNREADABLE,
        to: wanted,
        ...blockedBy('read.incomplete', `could not read the level the team "${slug}" holds`),
      });
      continue;
    }
    if (sameLevel(held, wanted)) continue;

    const change = {
      key,
      from: held ?? null,
      to: wanted === REVOKED ? wanted : canonicalLevel(wanted),
    };
    const source = inherited?.[slug];
    if (source !== undefined && held !== undefined && lowersLevel(held, wanted)) {
      changes.push({ ...change, ...inheritedProblem(slug, held, source) });
      continue;
    }
    /** A custom role is known to give admin only when it was observed to. */
    const takesAdmin =
      (held === 'admin' && canonicalLevel(wanted) !== 'admin') || reach?.[slug] !== undefined;
    const blocked = takesAdmin ? reachProblem(options.actor, reach?.[slug]) : undefined;
    changes.push(
      blocked === undefined
        ? { ...change, payload: { slug, level: wanted } }
        : { ...change, ...blocked },
    );
  }
}
