/** The routes of an organization's security settings, and the keys that name them. */

export const CONFIGURATIONS_PATH = '/orgs/{org}/code-security/configurations';
export const CONFIGURATION_PATH = `${CONFIGURATIONS_PATH}/{configuration_id}`;
export const DEFAULTS_PATH = `${CONFIGURATIONS_PATH}/defaults`;
export const DETACH_PATH = `${CONFIGURATIONS_PATH}/detach`;
export const IMMUTABLE_PATH = '/orgs/{org}/settings/immutable-releases';
export const IMMUTABLE_REPOSITORIES_PATH = `${IMMUTABLE_PATH}/repositories`;
export const PATTERNS_PATH = '/orgs/{org}/secret-scanning/pattern-configurations';

export const AI_SCAN_PATH = '/orgs/{org}/code-scanning/ai-scan';

export const PREFIX = 'organization.security.';
export const CONFIGURATIONS_KEY = `${PREFIX}configurations.`;
export const IMMUTABLE_KEY = `${PREFIX}immutable_releases.`;
export const AI_SCAN_KEY = `${PREFIX}ai_scan.`;
export const PATTERNS_KEY = `${PREFIX}push_protection_patterns.`;
