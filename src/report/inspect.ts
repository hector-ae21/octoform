/** The text form of what `inspect` reads. */

import { printable } from './format.js';
import { TEXT_IO } from './io.js';
import type {
  InspectedApps,
  InspectedCapabilities,
  InspectedMembers,
  InspectedOwner,
  Io,
} from '../types/index.js';

/** Print one owner's resolved configuration as text. */
export function reportInspectedConfig(
  entries: InspectedOwner[],
  say: Io['say'] = TEXT_IO.say,
): void {
  for (const entry of entries) {
    say(`=== ${printable(entry.owner)} ===`);
    say(JSON.stringify(entry.resolved, null, 2));
    say('');
  }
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
