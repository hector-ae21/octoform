/** Name of every collection resource the live suite creates. */
export const TEST_NAME = 'octoform-live-test';

/** Name of the organization ruleset, which shares no namespace with the repository one. */
export const ORGANIZATION_RULESET = `${TEST_NAME}-org`;

/** Name of the variables, which GitHub limits to letters, digits and underscores. */
export const VARIABLE_NAME = 'OCTOFORM_LIVE_TEST';

/** What a repository name has to contain before the suite accepts it. */
export const REPOSITORY_MARK = 'live-test';

/** Whether two spellings name the same thing, as GitHub compares names. */
export function sameName(left, right) {
  return String(left).toLowerCase() === String(right).toLowerCase();
}
