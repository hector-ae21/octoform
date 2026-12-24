import type { Octokit } from '@octokit/rest';
import { isExcluded, repoType } from '../config/resolve.js';
import { reportSkipped } from './plan.js';
import { detectLimits, detectOwnerKind, listRepos, readPropertyValues } from '../github/client.js';
import { sameName } from '../core/names.js';
import { printable } from '../report/format.js';
import type {
  AuditConfig,
  AuditResult,
  Finding,
  OwnerKind,
  OwnerScope,
  RepoState,
} from '../types/index.js';

export type { Finding } from '../types/index.js';

/**
 * Read-only. Reports what deviates from the declared expectations and never
 * changes anything, so it is safe to run before any of the configuration is trusted.
 *
 * Returns how many things need attention: each finding, and one more when the
 * recorded types had to be checked and could not be read.
 */
export async function audit(octokit: Octokit, scope: OwnerScope): Promise<number> {
  const { findings, unchecked } = await auditOwner(octokit, scope);
  return findings.length + (unchecked ? 1 : 0);
}

/**
 * {@link audit}, telling apart what was found from what could not be checked.
 *
 * @param only - The one repository to look at.
 */
export async function auditOwner(
  octokit: Octokit,
  scope: OwnerScope,
  only?: string,
): Promise<AuditResult> {
  const kind = await detectOwnerKind(octokit, scope.owner);
  const limits = await detectLimits(octokit, scope.owner, kind);
  const listed = await listRepos(octokit, scope.owner, kind);
  const all = only === undefined ? listed : listed.filter((r) => sameName(r.name, only));

  const property = scope.classify?.property;
  const types =
    property && kind === 'org'
      ? await readPropertyValues(octokit, scope.owner, property)
      : new Map<string, string>();

  if (types === undefined) {
    console.log(
      `Note: could not read the "${printable(property ?? '')}" property values, so whether a ` +
        `repository without a type in the configuration file has one is unknown.\n`,
    );
  } else if (property && kind === 'org' && types.size === 0) {
    console.log(
      `Note: no values found for the "${property}" custom property. Either none ` +
        `are set yet, or no repository is visible. Types declared in the ` +
        `configuration file are still used.\n`,
    );
  }

  for (const repo of all) repo.type = types?.get(repo.name);

  const excluded = all.filter((r) => isExcluded(scope, r.name));
  const considered = all.filter((r) => !isExcluded(scope, r.name));

  const findings: Finding[] = [];
  for (const repo of considered) {
    findings.push(...inspect(repo, scope, types !== undefined));
  }
  const unchecked =
    types === undefined &&
    scope.audit?.require_type !== false &&
    considered.some((repo) => !repo.archived && !repoType(scope, repo));

  report(scope, kind, considered, excluded, findings, limits.plan, limits.orgRulesets);
  const skipped = considered.filter((repo) => repo.archived).map((repo) => repo.name);
  reportSkipped(skipped.map((repo) => ({ repo, reason: 'archived' })));
  return { findings, unchecked, skipped };
}

function inspect(repo: RepoState, scope: OwnerScope, typesRead: boolean): Finding[] {
  const rules: AuditConfig = scope.audit ?? {};
  const found: Finding[] = [];

  if (repo.archived) return found;

  if (typesRead && rules.require_type !== false && !repoType(scope, repo)) {
    found.push({ repo: repo.name, issue: 'no type recorded' });
  }

  if (matchesVisibility(repo, rules.require_description?.visibility) && !repo.description) {
    found.push({ repo: repo.name, issue: 'no description' });
  }

  if (matchesVisibility(repo, rules.require_topics?.visibility) && repo.topics.length === 0) {
    found.push({ repo: repo.name, issue: 'no topics' });
  }

  if (typeof rules.max_topics === 'number' && repo.topics.length > rules.max_topics) {
    found.push({
      repo: repo.name,
      issue: `${repo.topics.length} topics, over the limit of ${rules.max_topics}`,
    });
  }

  return found;
}

/**
 * An absent `visibility` means the rule was not declared at all, which is the
 * tri-state "not managed" and must not match anything.
 */
function matchesVisibility(repo: RepoState, visibility: string | undefined): boolean {
  if (visibility === undefined) return false;
  return repo.visibility === visibility;
}

function report(
  scope: OwnerScope,
  kind: OwnerKind,
  considered: RepoState[],
  excluded: RepoState[],
  findings: Finding[],
  plan: string | undefined,
  orgRulesets: boolean | null,
): void {
  const width = Math.max(...considered.map((r) => printable(r.name).length), 4);

  const label = kind === 'org' ? 'Organisation' : 'Personal account';
  console.log(`${label}: ${scope.owner}${plan ? ` (${plan} plan)` : ''}`);
  if (kind === 'org' && orgRulesets === null) {
    console.log('Could not determine whether organization-wide rulesets are available.');
  } else if (kind === 'org' && !orgRulesets) {
    console.log(
      'Organization-wide rulesets are not available on this plan. Branch rules ' +
        'are applied per repository instead.',
    );
  }
  console.log('');

  console.log(`${'REPO'.padEnd(width)}  ${'TYPE'.padEnd(14)}  VISIBILITY`);
  for (const repo of [...considered].sort(sortByTypeThenName(scope))) {
    const type = repoType(scope, repo) ?? '-';
    const archived = repo.archived ? ' (archived)' : '';
    const name = printable(repo.name).padEnd(width);
    console.log(`${name}  ${printable(type).padEnd(14)}  ${repo.visibility}${archived}`);
  }

  if (excluded.length > 0) {
    const names = excluded.map((r) => printable(r.name)).join(', ');
    console.log(`\nExcluded (${excluded.length}): ${names}`);
  }

  console.log('');
  if (findings.length === 0) {
    console.log('No findings.\n');
    return;
  }

  console.log(`${findings.length} finding(s):`);
  for (const finding of findings) {
    console.log(`  ${printable(finding.repo).padEnd(width)}  ${printable(finding.issue)}`);
  }
  console.log('');
}

function sortByTypeThenName(scope: OwnerScope) {
  return (a: RepoState, b: RepoState): number => {
    const ta = repoType(scope, a) ?? '~';
    const tb = repoType(scope, b) ?? '~';
    return ta === tb ? a.name.localeCompare(b.name) : ta.localeCompare(tb);
  };
}
