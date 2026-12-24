/**
 * Organisation roles: who holds them, and why octoform does not define them.
 *
 * This is assignment and nothing else, and that is a limit of the API rather
 * than a decision. The pinned description lists organisation roles and lets
 * them be granted to and revoked from users and teams; it has no endpoint that
 * creates one, and none at all for custom repository roles. A configuration
 * that named a role octoform could not find would therefore be naming a role,
 * not asking for one to be defined, and it is told so.
 *
 * There is one thing here that the ruleset bypass actors do not have. The role
 * listing maps a name to the id the assignment endpoints take, so a file can
 * say "Security manager" and octoform can still send a number. A ruleset's
 * repository roles have no such listing, which is why those are declared as
 * ids and these are not.
 */

import type { Blocked, ExistingRole, RoleHolders } from '../../types/index.js';
import { entryNamed, includesName, isBotLogin } from '../../core/names.js';
import { blockedBy } from '../diagnostics.js';

/** A role as GitHub returns it, reduced to what octoform compares. */
export function readRole(raw: {
  id?: number;
  name?: string;
  source?: string | null;
}): ExistingRole | undefined {
  if (!raw.name || raw.id === undefined) return undefined;
  const source =
    raw.source === 'Enterprise' || raw.source === 'Predefined' ? raw.source : 'Organization';
  return { id: raw.id, name: raw.name, source };
}

/**
 * What is wrong with a declared set of holders before anything is granted or
 * revoked.
 *
 * The two guards are the ones team membership already needed, for the same
 * reasons. An authoritative block naming nobody revokes the role from
 * everybody, which is what a half-rendered template looks like. And a run that
 * revokes the role from the account it is running as may be giving up the
 * permission it needed to put it back.
 *
 * A block that names users has to include that account. One that names only
 * teams is refused when the account holds the role directly today, since that
 * grant would be revoked. The bot account of an app cannot be given a role, so
 * it loses none it does not hold.
 *
 * @param holders - The declared holders.
 * @param actor - The login this run is authenticated as, when it is known.
 * @param heldBy - The logins that hold the role directly, when they were read.
 */
export function holderProblems(
  holders: RoleHolders,
  actor?: string,
  heldBy: readonly string[] = [],
): Blocked[] {
  const problems: Blocked[] = [];
  const users = holders.users ?? [];
  const teams = holders.teams ?? [];

  if (holders.authoritative) {
    if (users.length === 0 && teams.length === 0) {
      problems.push(
        blockedBy(
          'declaration.invalid',
          'an authoritative role that names nobody would revoke it from everyone, which is not something a blank section should say',
        ),
      );
    }
    const revokesActor =
      actor !== undefined &&
      (!isBotLogin(actor) || includesName(heldBy, actor)) &&
      !includesName(users, actor) &&
      (users.length > 0 || (teams.length > 0 && includesName(heldBy, actor)));
    if (revokesActor) {
      problems.push(
        blockedBy(
          'guard.lockout',
          `it would revoke the role from "${actor}", the account this run is authenticated as, which may be the permission it needs to grant it back`,
        ),
      );
    }
  }

  return problems;
}

/**
 * Whether taking a role away from some teams takes it from the running account.
 *
 * Only an account that holds the role through teams alone can lose it this way,
 * and an organization owner loses nothing with a role.
 *
 * @param role - The role as observed.
 * @param actor - The login this run is authenticated as.
 * @param lost - The teams this change takes the role from.
 * @param gone - Every team the run takes the role from, `lost` included.
 * @returns `needed` when it does, `unread` when that could not be told, and
 *   nothing when the account keeps the role or never depended on those teams.
 */
export function roleReach(
  role: ExistingRole,
  actor: string,
  lost: readonly string[],
  gone: readonly string[],
): 'needed' | 'unread' | undefined {
  if (role.actorOwner === true || !includesName(role.indirect ?? [], actor)) return undefined;
  const member = (slug: string): boolean | undefined => entryNamed(role.actorTeams, slug)?.[1];
  const teams = role.teams ?? [];
  const taken = teams.filter((slug) => includesName(lost, slug));
  const staying = teams.filter((slug) => !includesName(gone, slug));
  if (taken.every((slug) => member(slug) === false)) return undefined;
  if (staying.some((slug) => member(slug) === true)) return undefined;
  return staying.every((slug) => member(slug) === false) &&
    taken.some((slug) => member(slug) === true)
    ? 'needed'
    : 'unread';
}

/** Who holds a role, in one line, for the report. */
export function describeHolders(holders: RoleHolders | ExistingRole): string {
  const users = holders.users ?? [];
  const teams = holders.teams ?? [];
  const parts: string[] = [];
  if (users.length > 0) parts.push(users.join(', '));
  if (teams.length > 0) parts.push(`teams ${teams.join(', ')}`);
  return parts.length === 0 ? 'nobody' : parts.join('; ');
}
