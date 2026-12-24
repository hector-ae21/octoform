/** Which grants close the difference between the declared access and the stored one. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { REVOKED, canonicalLevel, isBuiltIn, sameLevel } from '../../core/access.js';
import { entryNamed, sameName } from '../../core/names.js';
import type {
  AccessPolicy,
  ChangeProposal,
  PlanOptions,
  RepoStructure,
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
    const invitation = entryNamed(invitations, name);
    const login = collaborator?.[0] ?? invitation?.[0] ?? name;
    const key = `access.users.${login}`;

    if (current === undefined || invitations === undefined) {
      changes.push({
        key,
        from: UNREADABLE,
        to: wanted,
        blocked: 'could not read who already has access',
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
        blocked: `could not read the level "${login}" holds`,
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
        blocked:
          'a personal repository grants collaborators write access and nothing else, so no other level can be asked for',
      });
      continue;
    }

    if (held === 'admin' && !sameLevel(held, wanted)) {
      const blocked =
        options.actor === undefined
          ? 'the account this run is authenticated as is unknown, so nobody has admin access removed or lowered'
          : sameName(options.actor, login)
            ? 'this is the account octoform is authenticated as, and removing or lowering its own admin access would lock the run out of the repository'
            : undefined;
      if (blocked !== undefined) {
        changes.push({ key, from: held, to: wanted, blocked });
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
          blocked:
            'an invitation can only be amended to one of the built-in levels, so this one has to be answered or withdrawn before a custom role can be granted',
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
      from: null,
      to: canonicalLevel(wanted),
      payload: { login, level: wanted },
    });
  }
}

export function planTeamAccess(
  declared: NonNullable<AccessPolicy['teams']>,
  current: RepoStructure['teamAccess'],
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
        blocked: `there are no teams on a personal repository, so "${slug}" cannot be granted access`,
      });
      continue;
    }

    if (current === undefined) {
      changes.push({
        key,
        from: UNREADABLE,
        to: wanted,
        blocked: 'could not read which teams have access',
      });
      continue;
    }

    const held = team?.[1];
    if (held === UNREADABLE) {
      changes.push({
        key,
        from: UNREADABLE,
        to: wanted,
        blocked: `could not read the level the team "${slug}" holds`,
      });
      continue;
    }
    if (sameLevel(held, wanted)) continue;

    changes.push({
      key,
      from: held ?? null,
      to: wanted === REVOKED ? wanted : canonicalLevel(wanted),
      payload: { slug, level: wanted },
    });
  }
}
