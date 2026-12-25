import type { Octokit } from '@octokit/rest';
import { isExcluded, repoType } from '../config/resolve.js';
import { detectLimits, detectOwnerKind, listRepos, readPropertyValues } from '../github/client.js';
import { sameName } from '../core/names.js';
import { printable } from '../report/format.js';
import { renderAudit } from '../report/audit.js';
import { TEXT_IO } from '../report/io.js';
import type {
  AuditConfig,
  AuditResult,
  Finding,
  OwnerScope,
  Problem,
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
  const result = await auditOwner(octokit, scope);
  for (const note of result.notes) TEXT_IO.say(`Note: ${printable(note.message)}\n`);
  renderAudit(scope, result, TEXT_IO.say);
  return result.findings.length + (result.unchecked ? 1 : 0);
}

/**
 * What an audit found for one owner, telling apart what was found from what
 * could not be checked. Prints nothing.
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

  const notes: Problem[] = [];
  if (types === undefined) {
    notes.push({
      code: 'github.error',
      message:
        `could not read the "${property ?? ''}" property values, so whether a ` +
        `repository without a type in the configuration file has one is unknown.`,
    });
  } else if (property && kind === 'org' && types.size === 0) {
    notes.push({
      code: 'run.no-property-values',
      message:
        `no values found for the "${property}" custom property. Either none ` +
        `are set yet, or no repository is visible. Types declared in the ` +
        `configuration file are still used.`,
    });
  }

  for (const repo of all) repo.type = types?.get(repo.name);

  const excluded = all.filter((r) => isExcluded(scope, r.name)).map((r) => r.name);
  const considered = all.filter((r) => !isExcluded(scope, r.name));

  const findings: Finding[] = [];
  for (const repo of considered) {
    findings.push(...inspect(repo, scope, types !== undefined));
  }
  const unchecked =
    types === undefined &&
    scope.audit?.require_type !== false &&
    considered.some((repo) => !repo.archived && !repoType(scope, repo));

  return {
    findings,
    unchecked,
    skipped: considered.filter((repo) => repo.archived).map((repo) => repo.name),
    kind,
    considered,
    excluded,
    ...(limits.plan === undefined ? {} : { plan: limits.plan }),
    organizationRulesets: limits.orgRulesets,
    notes,
  };
}

function inspect(repo: RepoState, scope: OwnerScope, typesRead: boolean): Finding[] {
  const rules: AuditConfig = scope.audit ?? {};
  const found: Finding[] = [];

  if (repo.archived) return found;

  if (typesRead && rules.require_type !== false && !repoType(scope, repo)) {
    found.push({ repo: repo.name, code: 'audit.no-type', issue: 'no type recorded' });
  }

  if (matchesVisibility(repo, rules.require_description?.visibility) && !repo.description) {
    found.push({ repo: repo.name, code: 'audit.no-description', issue: 'no description' });
  }

  if (matchesVisibility(repo, rules.require_topics?.visibility) && repo.topics.length === 0) {
    found.push({ repo: repo.name, code: 'audit.no-topics', issue: 'no topics' });
  }

  if (typeof rules.max_topics === 'number' && repo.topics.length > rules.max_topics) {
    found.push({
      repo: repo.name,
      code: 'audit.too-many-topics',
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
