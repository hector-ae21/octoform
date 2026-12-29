/** The settings of a repository read back as configuration. */

import { UNREADABLE } from '../../config/sentinels.js';
import { stated } from '../adoption.js';
import { ARCHIVE_KEY } from './keys.js';
import { readRepositorySettings } from './read.js';
import type {
  Adoption,
  AdoptionContexts,
  CodeScanningLanguage,
  CodeScanningPolicy,
  DependabotRunnerPolicy,
  ExistingAiScan,
  ExistingCodeScanning,
  ExistingDependabotRunner,
  Omission,
  PolicySet,
} from '../../types/index.js';

/** Declares everything that is only asked for when a policy manages it. */
const EVERYTHING: PolicySet = {
  features: { sponsorships: true },
  security: {
    vulnerability_alerts: true,
    automated_security_fixes: true,
    private_vulnerability_reporting: true,
    immutable_releases: true,
    code_scanning_default_setup: true,
    dependabot_runner: { type: 'standard' },
    ai_scan: { pull_requests: true, repository: true, scheduled: true },
  },
};

const LANGUAGES: readonly CodeScanningLanguage[] = [
  'actions',
  'c-cpp',
  'csharp',
  'go',
  'java-kotlin',
  'javascript-typescript',
  'python',
  'ruby',
  'swift',
];

/** Keys a generated file never holds: the name is the entry's own, and nothing archives. */
const NEVER = new Set(['repo.name', ARCHIVE_KEY]);

/** The options of a configured default setup that the configuration can state. */
function scanningOptions(held: ExistingCodeScanning): CodeScanningPolicy {
  const languages = held.languages?.filter((name): name is CodeScanningLanguage =>
    LANGUAGES.includes(name as CodeScanningLanguage),
  );
  const complete = languages !== undefined && languages.length === held.languages?.length;
  const runner =
    held.runner_type === 'standard' || (held.runner_type === 'labeled' && held.runner_label)
      ? {
          type: held.runner_type,
          ...(held.runner_type === 'labeled' ? { label: held.runner_label as string } : {}),
        }
      : undefined;
  return stated({
    languages: complete ? languages : undefined,
    query_suite: held.query_suite,
    threat_model: held.threat_model,
    runner,
  });
}

/** The runner worth stating: the standard one is what an unset repository has. */
function labeledRunner(held: ExistingDependabotRunner): DependabotRunnerPolicy | undefined {
  const { type, label, group } = held;
  return type === 'labeled' && label ? { type, label, ...(group ? { group } : {}) } : undefined;
}

/** The scans that are on, since each one is off until it is turned on. */
function enabledScans({ refused: _, ...held }: ExistingAiScan): Record<string, true> {
  return Object.fromEntries(
    Object.entries(held)
      .filter(([, on]) => on === true)
      .map(([name]) => [name, true as const]),
  );
}

export async function adoptSettings({
  octokit,
  owner,
  repo,
}: AdoptionContexts['repository']): Promise<Adoption<PolicySet>> {
  const read = await readRepositorySettings(octokit, owner, repo, EVERYTHING);
  const groups: Record<string, Record<string, unknown>> = {};
  const omitted: Omission[] = [];
  const unread = new Map<string, string[]>();

  for (const [key, value] of Object.entries(read.settings)) {
    if (NEVER.has(key)) continue;
    if (value === UNREADABLE) {
      const reason = read.readFailures?.[key]?.reason ?? 'GitHub answered without the value';
      unread.set(reason, [...(unread.get(reason) ?? []), key]);
      continue;
    }
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    if (key === 'repo.visibility' && value !== 'public' && value !== 'private') {
      omitted.push({ family: key, reason: 'the visibility cannot be declared' });
      continue;
    }
    const [group = '', name = ''] = key.split('.');
    (groups[group] ??= {})[name] = value;
  }
  for (const [claim, family] of [
    ['security.dependabot_runner', 'security.dependabot_runner'],
    ['security.ai_scan.', 'security.ai_scan'],
  ] as const) {
    const reason = read.readFailures?.[claim]?.reason;
    if (reason !== undefined) unread.set(reason, [...(unread.get(reason) ?? []), family]);
  }
  for (const [reason, keys] of unread) {
    omitted.push({ family: keys.join(', '), reason: `could not be read: ${reason}` });
  }

  const security = groups['security'];
  if (security?.['advanced_security'] !== undefined && security['code_security'] !== undefined) {
    delete security['advanced_security'];
    omitted.push({
      family: 'security.advanced_security',
      reason: 'it cannot be declared beside security.code_security',
    });
  }
  if (security?.['code_scanning_default_setup'] === true && read.codeScanning) {
    const options = scanningOptions(read.codeScanning);
    if (Object.keys(options).length > 0) security['code_scanning'] = options;
  }
  const runner = read.dependabotRunner && labeledRunner(read.dependabotRunner);
  if (runner) (groups['security'] ??= {})['dependabot_runner'] = runner;
  const scans = enabledScans(read.aiScan ?? {});
  if (Object.keys(scans).length > 0) (groups['security'] ??= {})['ai_scan'] = scans;
  if (security?.['secret_scanning_delegated_bypass'] === true && read.bypassReviewers?.length) {
    omitted.push({
      family: 'security.secret_scanning_bypass_reviewers',
      reason: 'the reviewers are not generated',
    });
  }

  return {
    ...(Object.keys(groups).length > 0 ? { policy: groups as PolicySet } : {}),
    omitted,
  };
}
