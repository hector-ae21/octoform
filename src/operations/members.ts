/**
 * Deliberate, one-person-at-a-time changes to who is in an organization.
 *
 * These are commands rather than declarations, and that is the whole design.
 * Everything else octoform manages is a state a file can describe and a run
 * can converge on. Organization membership is not: an invitation is an act
 * addressed to a person, who is then emailed about it, and a file that listed
 * members authoritatively would remove somebody the first time a name was
 * mistyped. Neither belongs in something that runs on a schedule.
 *
 * So each of these takes one login, says what it is about to do, asks, and
 * does it once. GitHub's own note that inviting people too quickly runs into
 * secondary rate limiting is the API agreeing.
 */

import type { Octokit } from '@octokit/rest';
import { DEFAULT_INVITATION_ROLE, INVITATION_ROLES } from '../cli-contract.js';
import { abortMessage, confirm } from '../cli-prompt.js';
import {
  EXIT_AUTH_ERROR,
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from '../cli-exit-codes.js';
import { errorCode, errorExitStatus } from '../exit-status.js';
import { TEXT_IO, complain } from '../report/io.js';
import { readOrganizationPeople } from '../github/client.js';
import { readInvitation, removalProblems } from '../core/members.js';
import { confirmAndSend, ended as finished, stopped } from './operation.js';
import { findName, includesName, isBotLogin, sameName } from '../core/names.js';
import { errorStatus } from '../transports/errors.js';
import { printable } from '../report/format.js';
import type {
  ErrorCode,
  Io,
  MembershipOptions,
  MembersOutput,
  OrganizationPeople,
  OwnerRun,
  OwnerScope,
} from '../types/index.js';

export type { MembershipOptions } from '../types/index.js';

/** The roles GitHub's invitation endpoint accepts, in its own spelling. */
export { INVITATION_ROLES };

/** The login as the organization spells it, when it knows the person at all. */
function heldAs(people: OrganizationPeople, login: string): string {
  const known = [
    ...people.admins,
    ...people.members,
    ...people.outsideCollaborators,
    ...people.pending.flatMap((invitation) => invitation.login ?? []),
  ];
  return findName(known, login) ?? login;
}

/**
 * {@link removalProblems}, and the refusal to take administrator rights from
 * anybody while the actor is unknown, since it could be the one doing it, or
 * while it is the bot account of an app.
 */
function guardRemoval(login: string, admins: readonly string[], actor?: string): string[] {
  const problems = removalProblems(login, admins, actor);
  if (actor === undefined && includesName(admins, login)) {
    problems.push(
      `"${login}" is an owner of this organization, and the account this run is authenticated as is unknown, so it may be removing itself`,
    );
  }
  if (actor !== undefined && isBotLogin(actor) && includesName(admins, login)) {
    problems.push(
      `"${login}" is an owner of this organization, and this run is authenticated as a GitHub App, which does not remove or convert owners`,
    );
  }
  return problems;
}

/** How one run ended, as the document reports it. */
function ended(
  status: number,
  action: MembersOutput['action'],
  person: string,
  outcome: MembersOutput['outcome'],
  error?: { code: ErrorCode; message: string },
): OwnerRun<MembersOutput> {
  return finished<MembersOutput>(status, { person, action, outcome }, error);
}

/** The refusal of a destructive change that `yes` alone does not authorize. */
function unauthorized(
  action: 'remove' | 'convert',
  login: string,
  what: (quote: (value: string) => string) => string,
  options: MembershipOptions,
): OwnerRun<MembersOutput> | undefined {
  if (!options.yes || options.allowDestructive === true) return undefined;
  const refused = stopped(
    'refused',
    'run.needs-permission',
    (quote) =>
      `${what(quote)} is destructive, and --yes does not authorize it. Add --allow-destructive.`,
  );
  return ended(refused.status, action, login, refused.outcome, refused.error);
}

/** Ask for a destructive change of one membership, send it once, and say how it ended. */
async function sendDestructive(
  plan: string,
  owner: string,
  write: () => Promise<{ data: unknown }>,
  options: MembershipOptions,
  io: Io,
): ReturnType<typeof confirmAndSend> {
  return await confirmAndSend(
    plan,
    'look at the members with inspect members before trying again',
    write,
    options,
    io,
    {
      consequence: 'They have to be invited again to come back.',
      owner,
      authorized: options.allowDestructive === true,
    },
  );
}

/**
 * Invite somebody to the organization.
 *
 * The endpoint takes a numeric user id or an email address — not a login — so
 * a login is looked up first and the invitation is refused when nothing
 * answers to it. Inviting a stranger by a name nobody checked is exactly the
 * mistake this costs one request to avoid.
 */
export async function inviteMember(
  octokit: Octokit,
  scope: OwnerScope,
  login: string,
  options: MembershipOptions = {},
): Promise<number> {
  return (await runInvite(octokit, scope, login, options, TEXT_IO)).status;
}

/** {@link inviteMember}, returning what it did and printing and asking where `io` says. */
export async function runInvite(
  octokit: Octokit,
  scope: OwnerScope,
  login: string,
  options: MembershipOptions,
  io: Io,
): Promise<OwnerRun<MembersOutput>> {
  const role = options.role ?? DEFAULT_INVITATION_ROLE;
  if (!INVITATION_ROLES.includes(role as (typeof INVITATION_ROLES)[number])) {
    const message = (quote: (value: string) => string): string =>
      `"${quote(role)}" is not an invitation role. Use one of: ${INVITATION_ROLES.join(', ')}.`;
    complain(message(printable));
    return ended(EXIT_USAGE_ERROR, 'invite', login, 'refused', {
      code: 'usage.invalid-value',
      message: message(String),
    });
  }

  const people = await readOrganizationPeople(octokit, scope.owner);
  if (includesName([...people.admins, ...people.members], login)) {
    io.say(`${printable(login)} is already a member of ${printable(scope.owner)}.`);
    return ended(EXIT_SUCCESS, 'invite', login, 'unchanged');
  }

  const waiting = people.pending
    .map((raw) => readInvitation(raw))
    .find((invitation) => invitation.login !== null && sameName(invitation.login, login));
  if (waiting) {
    io.say(
      `${printable(login)} was already invited as ${printable(waiting.role)} and has been waiting ${waiting.waitingDays} day(s). Nothing was sent.`,
    );
    return ended(EXIT_SUCCESS, 'invite', login, 'unchanged');
  }

  let inviteeId: number;
  try {
    const { data } = await octokit.request('GET /users/{username}', { username: login });
    inviteeId = (data as { id: number }).id;
  } catch (error) {
    if (errorStatus(error) !== 404) {
      const message = (quote: (value: string) => string): string =>
        `Could not read the account "${quote(login)}", so nothing was sent: ${quote((error as Error).message)}`;
      complain(message(printable));
      return ended(
        errorExitStatus(error) === EXIT_AUTH_ERROR ? EXIT_AUTH_ERROR : EXIT_BLOCKED,
        'invite',
        login,
        'failed',
        { code: errorCode(error), message: message(String) },
      );
    }
    const message = (quote: (value: string) => string): string =>
      `No GitHub account called "${quote(login)}". The invitation endpoint takes a user id rather than a login, so there is nothing to invite.`;
    complain(message(printable));
    return ended(EXIT_BLOCKED, 'invite', login, 'failed', {
      code: 'github.not-found',
      message: message(String),
    });
  }

  io.say(
    `Invite ${printable(login)} to ${printable(scope.owner)} as ${printable(role)}. They will be emailed about it.`,
  );
  if (!options.yes) {
    const answer = await confirm('Send the invitation?', io.asks);
    if (answer !== 'yes') {
      const message = abortMessage(answer, 'Aborted. Nothing was sent.');
      io.say(message);
      return ended(EXIT_CHANGES_PENDING, 'invite', login, 'declined', {
        code: 'run.declined',
        message,
      });
    }
  }

  try {
    const route: string = 'POST /orgs/{org}/invitations';
    await octokit.request(route, { org: scope.owner, invitee_id: inviteeId, role });
    io.say('Invitation sent.');
    return ended(EXIT_SUCCESS, 'invite', login, 'invited');
  } catch (error) {
    complain(`FAILED — ${printable((error as Error).message)}`);
    return ended(EXIT_FAILED, 'invite', login, 'failed', {
      code: errorCode(error),
      message: (error as Error).message,
    });
  }
}

/**
 * Take somebody out of the organization, or withdraw the invitation they never
 * answered.
 *
 * One endpoint does both, which is why this command does not need to know
 * which case it is in: GitHub removes an active member and cancels a pending
 * invitation through the same request, and emails the person either way.
 */
export async function removeMember(
  octokit: Octokit,
  scope: OwnerScope,
  requested: string,
  options: MembershipOptions = {},
): Promise<number> {
  return (await runRemove(octokit, scope, requested, options, TEXT_IO)).status;
}

/** {@link removeMember}, returning what it did and printing and asking where `io` says. */
export async function runRemove(
  octokit: Octokit,
  scope: OwnerScope,
  requested: string,
  options: MembershipOptions,
  io: Io,
): Promise<OwnerRun<MembersOutput>> {
  const people = await readOrganizationPeople(octokit, scope.owner);
  const login = heldAs(people, requested);
  const problems = guardRemoval(login, people.admins, options.actor);
  if (problems.length > 0) {
    const message = `Refused: ${problems.join('; ')}.`;
    complain(printable(message));
    return ended(EXIT_BLOCKED, 'remove', login, 'refused', { code: 'run.refused', message });
  }

  const invited = people.pending.some((invitation) => invitation.login === login);
  const member = [...people.admins, ...people.members].includes(login);
  if (!member && !invited) {
    io.say(
      `${printable(login)} is not a member of ${printable(scope.owner)} and has no invitation waiting.`,
    );
    return ended(EXIT_SUCCESS, 'remove', login, 'unchanged');
  }

  const refused = unauthorized(
    'remove',
    login,
    (quote) => `Removing "${quote(login)}" from ${quote(scope.owner)}`,
    options,
  );
  if (refused) return refused;

  const sent = await sendDestructive(
    invited && !member
      ? `Withdraw the invitation to ${printable(login)}.`
      : `Remove ${printable(login)} from ${printable(scope.owner)}${people.admins.includes(login) ? ', who is an owner of it' : ''}. They lose every team and every repository the organization gave them.`,
    scope.owner,
    () =>
      octokit.request('DELETE /orgs/{org}/memberships/{username}', {
        org: scope.owner,
        username: login,
      }),
    options,
    io,
  );
  if ('error' in sent) return ended(sent.status, 'remove', login, sent.outcome, sent.error);

  io.say(invited && !member ? 'Invitation withdrawn.' : 'Removed.');
  /**
   * Worth saying because the request looks like it did more than it did:
   * membership granted through an enterprise team is not the organization's
   * to take away, and survives this.
   */
  io.say(
    'Any membership they hold through an enterprise team is unaffected, and has to be removed there.',
  );
  return ended(EXIT_SUCCESS, 'remove', login, invited && !member ? 'withdrawn' : 'removed');
}

/**
 * Turn a member into an outside collaborator.
 *
 * They stop being a member and keep only the repositories their current teams
 * gave them, which is a narrowing rather than a removal — but it is a removal
 * from the organization, so it is guarded exactly like one.
 */
export async function convertMember(
  octokit: Octokit,
  scope: OwnerScope,
  requested: string,
  options: MembershipOptions = {},
): Promise<number> {
  return (await runConvert(octokit, scope, requested, options, TEXT_IO)).status;
}

/** {@link convertMember}, returning what it did and printing and asking where `io` says. */
export async function runConvert(
  octokit: Octokit,
  scope: OwnerScope,
  requested: string,
  options: MembershipOptions,
  io: Io,
): Promise<OwnerRun<MembersOutput>> {
  const people = await readOrganizationPeople(octokit, scope.owner);
  const login = heldAs(people, requested);
  const problems = guardRemoval(login, people.admins, options.actor);
  if (problems.length > 0) {
    const message = `Refused: ${problems.join('; ')}.`;
    complain(printable(message));
    return ended(EXIT_BLOCKED, 'convert', login, 'refused', { code: 'run.refused', message });
  }

  if (people.outsideCollaborators.includes(login)) {
    io.say(`${printable(login)} is already an outside collaborator.`);
    return ended(EXIT_SUCCESS, 'convert', login, 'unchanged');
  }
  if (![...people.admins, ...people.members].includes(login)) {
    const message = (quote: (value: string) => string): string =>
      `${quote(login)} is not a member of ${quote(scope.owner)}, so there is no membership to convert.`;
    complain(message(printable));
    return ended(EXIT_BLOCKED, 'convert', login, 'refused', {
      code: 'run.refused',
      message: message(String),
    });
  }

  const refused = unauthorized(
    'convert',
    login,
    (quote) => `Converting "${quote(login)}" of ${quote(scope.owner)}`,
    options,
  );
  if (refused) return refused;

  const sent = await sendDestructive(
    `Convert ${printable(login)} to an outside collaborator. They stop being a member and keep only the repositories their current teams allow.`,
    scope.owner,
    () =>
      octokit.request('PUT /orgs/{org}/outside_collaborators/{username}', {
        org: scope.owner,
        username: login,
      }),
    options,
    io,
  );
  if ('error' in sent) return ended(sent.status, 'convert', login, sent.outcome, sent.error);
  io.say('Converted.');
  return ended(EXIT_SUCCESS, 'convert', login, 'converted');
}

/** Cancel the invitation somebody has not answered yet. */
export async function withdrawInvitation(
  octokit: Octokit,
  scope: OwnerScope,
  login: string,
  options: MembershipOptions = {},
): Promise<number> {
  return (await runWithdraw(octokit, scope, login, options, TEXT_IO)).status;
}

/** {@link withdrawInvitation}, returning what it did and printing and asking where `io` says. */
export async function runWithdraw(
  octokit: Octokit,
  scope: OwnerScope,
  requested: string,
  options: MembershipOptions,
  io: Io,
): Promise<OwnerRun<MembersOutput>> {
  const pending = (await octokit.paginate('GET /orgs/{org}/invitations', {
    org: scope.owner,
    per_page: 100,
  })) as OrganizationPeople['pending'];
  const found = pending.find((raw) => raw.login && sameName(raw.login, requested));
  if (found?.id === undefined) {
    const missing = stopped(
      'failed',
      'github.not-found',
      (quote) =>
        `${quote(scope.owner)} has no invitation waiting for "${quote(requested)}". One sent to an email address has no login, and is withdrawn on GitHub.`,
    );
    return ended(missing.status, 'withdraw', requested, missing.outcome, missing.error);
  }

  const { id } = found;
  const invitation = readInvitation(found);
  const login = invitation.login ?? requested;
  const sent = await confirmAndSend(
    `Withdraw the invitation to ${printable(login)} to join ${printable(scope.owner)} as ${printable(invitation.role)}, waiting ${invitation.waitingDays} day(s).`,
    'run the command again, which reads the waiting invitations first',
    () =>
      octokit.request('DELETE /orgs/{org}/invitations/{invitation_id}', {
        org: scope.owner,
        invitation_id: id,
      }),
    options,
    io,
  );
  if ('error' in sent) return ended(sent.status, 'withdraw', login, sent.outcome, sent.error);
  io.say('Invitation withdrawn.');
  return ended(EXIT_SUCCESS, 'withdraw', login, 'withdrawn');
}
