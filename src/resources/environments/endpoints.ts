/** The routes of a repository's environments. */

/** Every environment of a repository. */
export const ENVIRONMENTS_PATH = '/repos/{owner}/{repo}/environments';

/** One environment. */
export const ENVIRONMENT_PATH = `${ENVIRONMENTS_PATH}/{environment_name}`;

/** The branch and tag patterns that may deploy to an environment. */
export const PATTERNS_PATH = `${ENVIRONMENT_PATH}/deployment-branch-policies`;

/** The App rules enabled on an environment. */
export const RULES_PATH = `${ENVIRONMENT_PATH}/deployment_protection_rules`;

/** The Apps that can be enabled on an environment. */
export const APPS_PATH = `${RULES_PATH}/apps`;

/** The variables of an environment. */
export const ENVIRONMENT_VARIABLES_PATH = `${ENVIRONMENT_PATH}/variables`;

/** The secrets of an environment. */
export const ENVIRONMENT_SECRETS_PATH = `${ENVIRONMENT_PATH}/secrets`;
