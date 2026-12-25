/** Which changes close the difference for teams and the people on them. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { matchByName } from '../../core/collections.js';
import { entryNamed, findName, includesName, nameKey, sameName } from '../../core/names.js';
import { roleReach } from '../roles/model.js';
import {
  declaredMembership,
  deletedTeams,
  descendantTeams,
  describeTeam,
  membershipProblems,
  sameTeam,
  slugFromName,
  teamBody,
  teamName,
  teamProblems,
} from './model.js';
import { allOf, blockedBy, blockedIf, warnedBy, warnedIf } from '../diagnostics.js';
import type { Draft } from '../drafts.js';
import type {
  Blocked,
  Warned,
  ExistingRole,
  ExistingTeam,
  OrganizationPolicy,
  OwnerKind,
  Risk,
  TeamMembership,
  TeamPolicy,
} from '../../types/index.js';

/** What the run knows about who it is and what teams give. */
interface TeamContext {
  actor: string | undefined;
  /** Logins of the organization owners, when they were asked for and read. */
  owners?: string[];
  roles?: Record<string, ExistingRole>;
}

/** Why deleting a team is refused, when the running account may depend on it for a role. */
function deletionProblem(
  team: string,
  existing: Record<string, ExistingTeam>,
  deleted: readonly string[],
  { actor, roles }: TeamContext,
): Blocked | undefined {
  if (actor === undefined) return undefined;
  const lost = [team, ...descendantTeams(existing, team)];
  for (const [name, role] of Object.entries(roles ?? {})) {
    const reach = roleReach(role, actor, lost, deleted);
    if (reach === 'needed') {
      return blockedBy(
        'guard.lockout',
        `the account this run is authenticated as holds the organization role "${name}" only through teams, this one among them, so deleting it could be the last change that account can make`,
      );
    }
    if (reach === 'unread') {
      return blockedBy(
        'read.incomplete',
        `could not read whether the account this run is authenticated as depends on this team for the organization role "${name}", so it is not deleted`,
      );
    }
  }
  return undefined;
}

/**
 * Why a team is refused for the name it would be sent: GitHub would file it
 * under another slug than the one it is declared under, so no later run would
 * find it. The key is that name when none is declared and the slug has to be
 * derived again. A team already under its key is left as it is while its name
 * stays, and so is a name that leaves nothing to derive a slug from.
 */
function slugProblem(
  slug: string,
  declared: TeamPolicy,
  current: ExistingTeam | undefined,
): Blocked | undefined {
  const { name } = declared;
  const held = current !== undefined && sameName(current.slug, slug);
  if (held && (name === undefined || current.name === name)) return undefined;
  const derived = slugFromName(teamName(slug, declared));
  if (derived === '' || sameName(derived, slug)) return undefined;
  const source =
    name === undefined ? `the key "${slug}", which is sent as its name` : `the name "${name}"`;
  const renaming =
    name === undefined
      ? ''
      : `, adding rename_from: [${slug}] if the team exists with the old slug`;
  return blockedBy(
    'declaration.invalid',
    `GitHub derives the slug "${derived}" from ${source}, so a team declared as "${slug}" would not be found again: declare it under "${derived}"${renaming}`,
  );
}

/** What GitHub deletes along with a team, when some of it was never declared. */
function childWarning(
  team: string,
  existing: Record<string, ExistingTeam>,
  declared: ReadonlyMap<string, TeamPolicy>,
): Warned | undefined {
  const named = [...declared].flatMap(([slug, entry]) => [slug, ...(entry.rename_from ?? [])]);
  const children = descendantTeams(existing, team);
  return children.every((child) => includesName(named, child))
    ? undefined
    : warnedBy(
        'removal.contents',
        `GitHub deletes its child teams with it: ${children.join(', ')}`,
      );
}

/**
 * Teams, which are the first thing octoform plans that refers to another thing
 * it is planning in the same run.
 *
 * A child team names its parent, so a child whose parent this run is creating,
 * whether the child is new or not, carries that creation as a prerequisite. The graph then does both halves:
 * the parent is attempted first, and a child whose parent failed is blocked
 * rather than sent to sit under a team that does not exist.
 */
export function planTeams(
  owner: string,
  ownerKind: OwnerKind,
  existing: Record<string, ExistingTeam> | undefined,
  policy: OrganizationPolicy,
  context: TeamContext,
  draft: Draft,
): void {
  const { actor } = context;
  const deleted = deletedTeams(policy.teams ?? {}, existing);
  const declared = new Map<string, TeamPolicy>();
  for (const [slug, team] of Object.entries(policy.teams ?? {})) {
    if (isManaged(team)) declared.set(slug, team as TeamPolicy);
  }
  if (declared.size === 0) return;

  const problems = teamProblems(declared, existing);
  const byName = new Map(
    Object.entries(existing ?? {}).map(([slug, team]) => [nameKey(slug), team]),
  );

  for (const [slug, team] of declared) {
    const key = `organization.teams.${slug}`;
    const shown = describeTeam(slug, team);

    if (ownerKind === 'user') {
      draft(key, null, shown, {
        ...blockedBy(
          'unsupported.owner-kind',
          `"${owner}" is a personal account, which has no teams`,
        ),
      });
      continue;
    }

    const wrong = allOf(problems.get(slug) ?? []);
    if (wrong) {
      /** A team that may exist already is not a creation, whatever else is wrong. */
      const exists =
        existing === undefined ||
        matchByName(byName, nameKey(slug), team.rename_from?.map(nameKey)) !== undefined;
      draft(key, null, shown, {
        ...wrong,
        ...(exists && ownerKind === 'org' ? { operation: 'update' as const } : {}),
      });
      continue;
    }

    if (existing === undefined) {
      draft(
        key,
        UNREADABLE,
        shown,
        blockedBy('read.incomplete', 'could not read the organization teams'),
      );
      continue;
    }

    const found = matchByName(byName, nameKey(slug), team.rename_from?.map(nameKey));
    /** A parent that already exists is asked for by the slug GitHub holds. */
    const held = team.parent ? byName.get(nameKey(team.parent))?.slug : undefined;
    const wanted = held === undefined ? team : { ...team, parent: held };

    if (team.mode === 'absent') {
      if (!found) continue;
      const blocked = deletionProblem(found.entry.slug, existing, deleted, context);
      const warning = childWarning(found.entry.slug, existing, declared);
      draft(key, describeTeam(found.entry.slug, found.entry), null, {
        operation: 'delete',
        risk: 'destructive',
        payload: { team: found.entry.slug, remove: true },
        ...blockedIf(blocked),
        ...warnedIf(warning),
      });
      continue;
    }

    /**
     * A team under a parent this run is creating has to wait for it. Only a
     * parent that is actually being created counts: one that already exists is
     * nothing to wait for.
     */
    const parent = team.parent ? findName(declared.keys(), team.parent) : undefined;
    const waitsFor = parent && !byName.has(nameKey(parent)) ? [`organization.teams.${parent}`] : [];
    const misnamed = slugProblem(slug, team, found?.entry);

    if (!found) {
      draft(key, null, shown, {
        waitsFor,
        payload: { team: slug, body: teamBody(slug, wanted, true) },
        ...blockedIf(misnamed),
      });
      /** Nobody is on a team that does not exist yet, so everyone is an addition. */
      if (team.membership) {
        planMembership(owner, slug, undefined, team.membership, context, [key], draft);
      }
      continue;
    }

    if (team.membership) {
      planMembership(owner, found.entry.slug, found.entry, team.membership, context, [], draft);
    }

    if (sameTeam(found.entry, slug, team)) continue;

    draft(key, describeTeam(found.entry.slug, found.entry), shown, {
      operation: 'update',
      risk: teamRisk(found.entry, team),
      waitsFor,
      payload: {
        team: found.entry.slug,
        body: teamBody(slug, wanted, !sameName(found.entry.slug, slug)),
      },
      ...blockedIf(misnamed),
    });
  }
}

/**
 * Who is on a team.
 *
 * Additive by default, so nobody is removed for not appearing in a file, and
 * a person is only removed when the block says `authoritative` and survives
 * the guards in {@link membershipProblems}.
 *
 * A pending invitation counts as somebody already asked. Without that, every
 * run would see the same person missing and send the same invitation again —
 * the same lesson repository collaborators taught, and the reason the team's
 * pending list is read at all.
 */
function planMembership(
  owner: string,
  slug: string,
  team: ExistingTeam | undefined,
  declared: TeamMembership,
  { actor, owners }: TeamContext,
  waitingForTeam: string[],
  draft: Draft,
): void {
  const key = (login: string): string => `organization.membership.${slug}.${login}`;
  const wanted = declaredMembership(declared);

  const refused = allOf(membershipProblems(declared, actor));
  if (refused) {
    if (wanted.size === 0) {
      draft(`organization.membership.${slug}`, null, 'nobody', refused);
    }
    for (const [login, role] of wanted) {
      draft(key(login), null, role, refused);
    }
    return;
  }

  /**
   * A team this run is creating has nobody on it yet, and no membership to
   * read. Everyone declared is an addition, waiting on the team itself.
   */
  const held = team?.members;
  if (team !== undefined && held === undefined) {
    for (const [login, role] of wanted) {
      draft(
        key(login),
        UNREADABLE,
        role,
        blockedBy('read.incomplete', `could not read who is on "${slug}"`),
      );
    }
    return;
  }

  const unguarded = declared.authoritative === true && actor === undefined;
  const unknownActor = blockedBy(
    'guard.actor-unknown',
    'the account this run is authenticated as is unknown, so nobody is removed from or demoted in an authoritative membership',
  );

  for (const [name, role] of wanted) {
    const active = entryNamed(held?.active, name);
    const pending = entryNamed(held?.pending, name);
    const login = active?.[0] ?? pending?.[0] ?? name;
    const current = active?.[1];
    const invited = pending?.[1];

    if (current === role || (current === undefined && invited === role)) continue;
    /** GitHub reports an organization owner as a maintainer whatever is asked. */
    const maintains = (current ?? invited) === 'maintainer';
    if (role === 'member' && maintains && includesName(owners ?? [], login)) continue;

    const demotesActor =
      actor !== undefined &&
      sameName(actor, login) &&
      current === 'maintainer' &&
      role === 'member';
    const blocked = demotesActor
      ? blockedBy(
          'guard.lockout',
          `it would demote "${actor}", the account this run is authenticated as, from maintainer, which could be the last change that account can make to this team`,
        )
      : unguarded && current === 'maintainer'
        ? unknownActor
        : undefined;

    draft(key(login), current ?? (invited === undefined ? null : `${invited} (invited)`), role, {
      operation: current === undefined && invited === undefined ? 'attach' : 'update',
      risk: role === 'maintainer' && current !== 'maintainer' ? 'sensitive' : 'normal',
      waitsFor: waitingForTeam,
      payload: { team: slug, login, role },
      ...blockedIf(blocked),
    });
  }

  if (!declared.authoritative) return;

  /**
   * Removal takes the person out of every repository the team has access to,
   * which is why it is destructive rather than an ordinary update: the team is
   * the reason they could reach any of them.
   */
  for (const [login, role] of Object.entries({ ...held?.active, ...held?.pending })) {
    if (includesName(wanted.keys(), login)) continue;
    draft(key(login), role, null, {
      operation: 'detach',
      risk: 'destructive',
      waitsFor: waitingForTeam,
      payload: { team: slug, login, remove: true },
      ...blockedIf(unguarded ? unknownActor : undefined),
    });
  }
}

/**
 * What a team change costs.
 *
 * Widening a secret team to closed shows it, and everything about it, to the
 * whole organisation. Nothing else here is more than a label: a description, a
 * notification setting, a move between parents.
 */
function teamRisk(current: ExistingTeam, declared: TeamPolicy): Risk {
  return current.privacy === 'secret' && declared.privacy === 'closed' ? 'sensitive' : 'normal';
}
