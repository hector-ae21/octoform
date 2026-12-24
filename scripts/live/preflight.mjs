import {
  ORGANIZATION_RULESET,
  REPOSITORY_MARK,
  TEST_NAME,
  VARIABLE_NAME,
  sameName,
} from './names.mjs';
import { readOrganizationSettings } from './settings.mjs';

const DEFAULT_LABELS = [
  'bug',
  'documentation',
  'duplicate',
  'enhancement',
  'good first issue',
  'help wanted',
  'invalid',
  'question',
  'wontfix',
];

/** Refuse a run whose confirmation or repository name is not the expected one. */
export function checkArguments({ owner, repo, confirm }) {
  if (!owner || !repo) throw new Error('--owner and --repo are required');
  if (confirm !== `${owner}/${repo}`) {
    throw new Error(`--confirm has to be exactly ${owner}/${repo}`);
  }
  if (!repo.includes(REPOSITORY_MARK)) {
    throw new Error(`The repository name has to contain "${REPOSITORY_MARK}"`);
  }
}

/**
 * Read what the run depends on, and refuse a repository that is in use or an
 * organization that already holds a resource of a test name. Sends no write.
 *
 * @returns What the phases are built from.
 * @throws Error naming every reason for the refusal.
 */
export async function preflight(github, { owner, repo }) {
  const org = `/orgs/${owner}`;
  const base = `/repos/${owner}/${repo}`;
  const reasons = [];

  const required = async (path) => {
    const { status, body } = await github.read(path);
    if (status !== 200) throw new Error(`Could not read ${path}: HTTP ${status}`);
    return body;
  };
  const optional = async (path, absent = [403, 404]) => {
    const { status, body } = await github.read(path);
    if (status === 200) return body;
    if (absent.includes(status)) return undefined;
    throw new Error(`Could not read ${path}: HTTP ${status}`);
  };
  const taken = (kind, list, name, field = 'name') => {
    if ((list ?? []).some((entry) => sameName(entry[field], name))) {
      reasons.push(`${kind} "${name}" exists already`);
    }
  };

  const actor = (await required('/user')).login;
  const organization = await required(org);
  const settings = await required(base);

  const branches = await required(`${base}/branches`);
  if (branches.length > 1) reasons.push('the repository has more than one branch');
  if (branches.some((branch) => branch.protected)) reasons.push('its branch is protected');
  const environments = await optional(`${base}/environments`);
  if (environments?.environments?.length) reasons.push('the repository has environments');
  const rulesets = await optional(`${base}/rulesets?includes_parents=false`);
  if (rulesets?.length) reasons.push('the repository has rulesets');
  const labels = await required(`${base}/labels`);
  if (labels.some((label) => !DEFAULT_LABELS.includes(label.name))) {
    reasons.push("the repository has labels beyond GitHub's defaults");
  }
  const variables = await optional(`${base}/actions/variables`);
  if (variables?.variables?.length) reasons.push('the repository has variables');

  taken('milestone', await required(`${base}/milestones?state=all`), TEST_NAME, 'title');
  taken('team', await required(`${org}/teams`), TEST_NAME, 'slug');
  taken('property', await required(`${org}/properties/schema`), TEST_NAME, 'property_name');
  taken('organization ruleset', await optional(`${org}/rulesets`), ORGANIZATION_RULESET);
  taken(
    'organization variable',
    (await optional(`${org}/actions/variables`))?.variables,
    VARIABLE_NAME,
  );
  taken('runner group', (await optional(`${org}/actions/runner-groups`))?.runner_groups, TEST_NAME);

  if (reasons.length > 0) {
    throw new Error(`Refusing to run against ${owner}/${repo}: ${reasons.join('; ')}.`);
  }

  const roles = await optional(`${org}/organization-roles`);
  const repoSetting = (path) => optional(`${base}/actions/${path}`, [403, 404, 409, 422]);
  return {
    owner,
    repo,
    actor,
    plan: organization.plan?.name ?? 'unknown',
    free: organization.plan?.name === 'free',
    private: settings.private === true,
    branch: branches[0]?.name,
    role: roles?.roles?.find((role) => role.name === 'all_repo_read')?.name,
    organization: await readOrganizationSettings(github, owner),
    repository: {
      settings,
      topics: settings.topics ?? [],
      retention: await repoSetting('permissions/artifact-and-log-retention'),
      workflow: await repoSetting('permissions/workflow'),
    },
  };
}
