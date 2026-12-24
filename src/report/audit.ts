/** The text form of an audit. */

import { repoType } from '../config/resolve.js';
import { printable } from './format.js';
import { reportSkipped } from './plan.js';
import type { AuditResult, Io, OwnerScope, RepoState } from '../types/index.js';

/** Print what one owner's audit found. */
export function renderAudit(scope: OwnerScope, result: AuditResult, say: Io['say']): void {
  const { kind, considered, excluded, plan, organizationRulesets, findings } = result;
  const width = Math.max(...considered.map((r) => printable(r.name).length), 4);

  const label = kind === 'org' ? 'Organization' : 'Personal account';
  say(`${label}: ${printable(scope.owner)}${plan ? ` (${printable(plan)} plan)` : ''}`);
  if (kind === 'org' && organizationRulesets === null) {
    say('Could not determine whether organization-wide rulesets are available.');
  } else if (kind === 'org' && !organizationRulesets) {
    say(
      'Organization-wide rulesets are not available on this plan. Branch rules ' +
        'are applied per repository instead.',
    );
  }
  say('');

  say(`${'REPO'.padEnd(width)}  ${'TYPE'.padEnd(14)}  VISIBILITY`);
  for (const repo of [...considered].sort(sortByTypeThenName(scope))) {
    const type = repoType(scope, repo) ?? '-';
    const archived = repo.archived ? ' (archived)' : '';
    const name = printable(repo.name).padEnd(width);
    say(`${name}  ${printable(type).padEnd(14)}  ${repo.visibility}${archived}`);
  }

  if (excluded.length > 0) {
    const names = excluded.map((name) => printable(name)).join(', ');
    say(`\nExcluded (${excluded.length}): ${names}`);
  }

  say('');
  if (findings.length === 0) {
    say('No findings.\n');
  } else {
    say(`${findings.length} finding(s):`);
    for (const finding of findings) {
      say(`  ${printable(finding.repo).padEnd(width)}  ${printable(finding.issue)}`);
    }
    say('');
  }
  reportSkipped(
    result.skipped.map((repo) => ({ repo, reason: 'archived' })),
    say,
  );
}

function sortByTypeThenName(scope: OwnerScope) {
  return (a: RepoState, b: RepoState): number => {
    const ta = repoType(scope, a) ?? '~';
    const tb = repoType(scope, b) ?? '~';
    return ta === tb ? a.name.localeCompare(b.name) : ta.localeCompare(tb);
  };
}
