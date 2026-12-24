import { UNREADABLE } from '../config/sentinels.js';
import type { ClassifyRule, RepoFacts } from '../types/index.js';

export type { RepoFacts } from '../types/index.js';

/** Every path any rule needs, so they can be fetched once, before matching. */
export function pathsUsedBy(rules: ClassifyRule[]): string[] {
  const paths = new Set<string>();
  for (const rule of rules) {
    if (rule.when.file_exists) paths.add(rule.when.file_exists);
  }
  return [...paths];
}

/**
 * The type the first matching rule proposes, or undefined when none match.
 * `UNREADABLE` when a rule needs a file that could not be read before any rule
 * has matched: that rule might have been the one, so nothing is proposed.
 *
 * First match wins, so order in the configuration file is significant and
 * narrower rules belong above broader ones — "a package.json with private:
 * true" has to be tested before "a package.json", or nothing would ever reach
 * the narrower rule. That is a property of the file, not of this code: octoform
 * has no idea which of the two is narrower.
 */
export function classifyRepo(
  rules: ClassifyRule[],
  facts: RepoFacts,
): string | typeof UNREADABLE | undefined {
  for (const rule of rules) {
    const matched = matches(rule, facts);
    if (matched === UNREADABLE) return UNREADABLE;
    if (matched) return rule.type;
  }
  return undefined;
}

function matches(rule: ClassifyRule, facts: RepoFacts): boolean | typeof UNREADABLE {
  const { visibility, file_exists: filePath, json } = rule.when;

  if (visibility !== undefined && facts.visibility !== visibility) return false;

  if (filePath === undefined) {
    return json === undefined;
  }

  const content = facts.files[filePath];
  if (content === UNREADABLE) return UNREADABLE;
  if (content === null || content === undefined) return false;
  if (json === undefined) return true;

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return false;
  }
  if (typeof parsed !== 'object' || parsed === null) return false;

  const record = parsed as Record<string, unknown>;
  return Object.entries(json).every(([key, expected]) => record[key] === expected);
}
