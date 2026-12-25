/** The text form of what `inspect` reads. */

import { leavesOf } from '../core/leaves.js';
import { entryNamed } from '../core/names.js';
import { display, printable } from './format.js';
import { TEXT_IO } from './io.js';
import type {
  InspectedApps,
  InspectedCapabilities,
  InspectedMembers,
  InspectedOwner,
  InspectedRepositoryPolicy,
  Io,
  OwnerScope,
  ValueOrigin,
} from '../types/index.js';

/**
 * Print one owner's resolved configuration as text, or what applies to the
 * repository that was asked about.
 */
export function reportInspectedConfig(
  entries: InspectedOwner[],
  say: Io['say'] = TEXT_IO.say,
): void {
  for (const entry of entries) {
    say(`=== ${printable(entry.owner)} ===`);
    if (entry.repository) reportRepositoryPolicy(entry.repository, entry.resolved, say);
    else say(JSON.stringify(entry.resolved, null, 2));
    say('');
  }
}

/** Longest value the column of origins is moved right for. */
const ALIGNED = 60;

function reportRepositoryPolicy(
  report: InspectedRepositoryPolicy,
  scope: OwnerScope,
  say: Io['say'],
): void {
  say(`Repository: ${printable(report.name)}`);
  if (report.typeUnknown) {
    say(
      '  type: unknown, so no type layer is applied. A custom property cannot be read offline; ' +
        'name the type with --type <type>.',
    );
  } else {
    say(`  type: ${printable(report.type ?? 'none')}`);
  }

  if (dependsOnType(report, scope)) {
    say('  whether it is managed also depends on the type: a type sets manage: false');
  }

  if (!report.managed && report.policy.manage !== false) {
    say('  not managed: listed under exclude.repos');
    return;
  }
  if (!report.managed) say('  not managed: manage is false');

  const rows = leavesOf(report.policy)
    .filter(({ path }) => report.managed || path === 'manage')
    .map(({ path, value }) => ({
      value: `${printable(path)}: ${written(value)}`,
      origins: report.origins[path] ?? [],
    }));
  if (rows.length === 0) say('  nothing is declared for this repository');
  const width = Math.max(
    0,
    ...rows.map((row) => row.value.length).filter((length) => length <= ALIGNED),
  );
  for (const row of rows) {
    say(`  ${row.value.padEnd(width)}    ${sources(row.origins)}`);
  }
}

/** Whether a type that is not known could stop the repository from being managed. */
function dependsOnType(report: InspectedRepositoryPolicy, scope: OwnerScope): boolean {
  return (
    report.typeUnknown === true &&
    report.managed &&
    entryNamed(scope.repos, report.name)?.[1].manage === undefined &&
    Object.values(scope.types ?? {}).some((type) => type.manage === false)
  );
}

function written(value: unknown): string {
  return typeof value === 'object' && value !== null
    ? printable(JSON.stringify(value))
    : display(value);
}

function sources(origins: ValueOrigin[]): string {
  return origins
    .map(
      (origin) =>
        `${origin.cancelled ? 'cancelled by' : 'from'} ${printable(origin.layer)} in ${printable(origin.file)}`,
    )
    .join(', ');
}

/** Print one organization's membership report as text. */
export function reportInspectedMembers(
  report: InspectedMembers,
  say: Io['say'] = TEXT_IO.say,
): void {
  say(`Organization: ${printable(report.owner)}`);
  say(`  owners: ${list(report.admins)}`);
  say(`  members: ${list(report.members)}`);
  say(`  outside collaborators: ${list(report.outsideCollaborators)}`);
  say(
    report.withoutTwoFactor === undefined
      ? '  without two-factor authentication: not visible to this token'
      : `  without two-factor authentication: ${list(report.withoutTwoFactor)}`,
  );

  if (report.pendingInvitations.length > 0) {
    say('  invited and waiting:');
    for (const invitation of report.pendingInvitations) {
      say(
        `    ${printable(invitation.login ?? invitation.email ?? 'unnamed')} as ${printable(invitation.role)}, ${invitation.waitingDays} day(s)`,
      );
    }
  }

  if (report.failedInvitations.length > 0) {
    say('  invitations that failed:');
    for (const invitation of report.failedInvitations) {
      say(
        `    ${printable(invitation.login ?? invitation.email ?? 'unnamed')}: ${printable(invitation.failedReason ?? 'no reason recorded')}`,
      );
    }
  }

  if (report.notInTheOrganization.length === 0) {
    say('  everybody the configuration names is already known here');
  } else {
    say('  named by the configuration but not in the organization:');
    for (const person of report.notInTheOrganization) {
      say(`    ${printable(person.login)}: ${person.named.map(printable).join(', ')}`);
    }
  }
  say('');
}

/** Print the apps installed in one organization as text. */
export function reportInspectedApps(report: InspectedApps, say: Io['say'] = TEXT_IO.say): void {
  say(`Organization: ${printable(report.owner)}`);
  if (report.apps.length === 0) say('  no installed apps');
  for (const app of report.apps) {
    const state = app.suspendedAt ? `, suspended since ${printable(app.suspendedAt)}` : '';
    say(`  ${printable(app.slug)} (installation ${app.id})${state}`);
    say(`    repositories: ${printable(app.repositorySelection)}`);
    say(`    permissions: ${list(app.permissions)}`);
    say(`    events: ${list(app.events)}`);
    say(`    installed ${printable(app.createdAt)}, updated ${printable(app.updatedAt)}`);
  }
  say('');
}

/** Print one owner's capability report as text. */
export function reportInspectedCapabilities(
  owner: string,
  report: InspectedCapabilities,
  say: Io['say'] = TEXT_IO.say,
): void {
  const label = report.discovery.kind === 'org' ? 'Organization' : 'Personal account';
  say(
    `${label}: ${printable(owner)} (id ${report.discovery.id})${report.plan ? ` — ${printable(report.plan)} plan` : ''}`,
  );
  const rulesets =
    report.organizationRulesets === null
      ? 'unknown, the probe could not be read'
      : report.organizationRulesets
        ? 'available'
        : 'not available';
  say(`  organization-wide rulesets: ${rulesets}`);
  if (report.notApplicable.length === 0) {
    say('  no declarations that do not apply to this owner');
  } else {
    say('  declarations that do not apply to this owner:');
    for (const finding of report.notApplicable)
      say(`    ${printable(finding.path)}: ${printable(finding.reason)}`);
  }
  if (report.repository) {
    const { name, visibility, rulesets } = report.repository;
    say(`  ${printable(name)} (${printable(visibility)}):`);
    say(
      `    rulesets: ${rulesets.status} — ${printable(rulesets.reason)} (${printable(rulesets.source)})`,
    );
  }
  say('');
}

function list(logins: readonly string[]): string {
  return logins.length === 0 ? 'none' : logins.map(printable).join(', ');
}
