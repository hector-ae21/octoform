/** Fields GitHub changes on its own, which no comparison looks at. */
const VOLATILE = new Set([
  'updated_at',
  'pushed_at',
  'size',
  'space',
  'disk_usage',
  'watchers',
  'watchers_count',
  'stargazers_count',
  'forks',
  'forks_count',
  'open_issues',
  'open_issues_count',
  'last_response',
  'temp_clone_token',
  'network_count',
  'subscribers_count',
  'score',
]);

const ORGANIZATION_READS = {
  organization: '',
  members: '/members',
  admins: '/members?role=admin',
  invitations: '/invitations',
  outside: '/outside_collaborators',
  teams: '/teams',
  roles: '/organization-roles',
  schema: '/properties/schema',
  values: '/properties/values',
  rulesets: '/rulesets',
  hooks: '/hooks',
  actions: '/actions/permissions',
  actionsRepositories: '/actions/permissions/repositories',
  actionsSelected: '/actions/permissions/selected-actions',
  actionsWorkflow: '/actions/permissions/workflow',
  actionsRetention: '/actions/permissions/artifact-and-log-retention',
  actionsForkApproval: '/actions/permissions/fork-pr-contributor-approval',
  actionsForkPrivate: '/actions/permissions/fork-pr-workflows-private-repos',
  selfHostedRunners: '/actions/permissions/self-hosted-runners',
  selfHostedRunnerRepositories: '/actions/permissions/self-hosted-runners/repositories',
  oidc: '/actions/oidc/customization/sub',
  oidcProperties: '/actions/oidc/customization/properties/repo',
  secrets: '/actions/secrets',
  variables: '/actions/variables',
  runnerGroups: '/actions/runner-groups',
  blocks: '/blocks',
  interaction: '/interaction-limits',
  installations: '/installations',
  issueTypes: '/issue-types',
  codeSecurity: '/code-security/configurations',
};

const REPOSITORY_READS = {
  settings: '',
  topics: '/topics',
  collaborators: '/collaborators',
  teams: '/teams',
  invitations: '/invitations',
  labels: '/labels',
  milestones: '/milestones?state=all',
  rulesets: '/rulesets?includes_parents=false',
  environments: '/environments',
  hooks: '/hooks',
  keys: '/keys',
  branches: '/branches',
  tags: '/tags',
  properties: '/properties/values',
  actions: '/actions/permissions',
  actionsSelected: '/actions/permissions/selected-actions',
  workflow: '/actions/permissions/workflow',
  access: '/actions/permissions/access',
  retention: '/actions/permissions/artifact-and-log-retention',
  forkApproval: '/actions/permissions/fork-pr-contributor-approval',
  forkPrivate: '/actions/permissions/fork-pr-workflows-private-repos',
  cacheRetention: '/actions/cache/retention-limit',
  cacheStorage: '/actions/cache/storage-limit',
  oidc: '/actions/oidc/customization/sub',
  secrets: '/actions/secrets',
  variables: '/actions/variables',
  autolinks: '/autolinks',
  alerts: '/vulnerability-alerts',
  fixes: '/automated-security-fixes',
  reporting: '/private-vulnerability-reporting',
  immutableReleases: '/immutable-releases',
  pages: '/pages',
  codeScanning: '/code-scanning/default-setup',
};

/** Order object keys and arrays, and drop volatile fields, so two readings compare. */
export function stable(value) {
  if (Array.isArray(value)) {
    return value.map(stable).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => !VOLATILE.has(key))
        .sort()
        .map((key) => [key, stable(value[key])]),
    );
  }
  return value;
}

/**
 * Read an organization and every repository in it. A route that cannot be read
 * is recorded with its status, so that it has to answer the same way again.
 */
export async function takeSnapshot(github, owner) {
  const get = async (path) => {
    const { status, body } = await github.read(path);
    if (status === 204) return { status };
    return status >= 200 && status < 300 ? body : { status, message: body?.message };
  };
  const each = async (base, reads) => {
    const record = {};
    for (const [name, path] of Object.entries(reads)) record[name] = await get(base + path);
    return record;
  };
  const org = `/orgs/${owner}`;
  const state = await each(org, ORGANIZATION_READS);
  if (state.organization.location === null) state.organization.location = '';

  state.roleAssignments = {};
  for (const role of state.roles.roles ?? []) {
    state.roleAssignments[role.name] = await each(`${org}/organization-roles/${role.id}`, {
      teams: '/teams',
      users: '/users',
    });
  }
  state.teamDetail = {};
  for (const team of listOf(state.teams)) {
    state.teamDetail[team.slug] = await each(`${org}/teams/${team.slug}`, {
      members: '/members',
      repos: '/repos',
    });
  }
  state.variableRepositories = {};
  for (const variable of listOf(state.variables, 'variables')) {
    if (variable.visibility !== 'selected') continue;
    state.variableRepositories[variable.name] = await get(
      `${org}/actions/variables/${variable.name}/repositories`,
    );
  }
  state.runnerGroupRepositories = {};
  for (const group of listOf(state.runnerGroups, 'runner_groups')) {
    if (group.visibility !== 'selected') continue;
    state.runnerGroupRepositories[group.name] = await get(
      `${org}/actions/runner-groups/${group.id}/repositories`,
    );
  }

  const repositories = await github.read(`${org}/repos?type=all`);
  if (!Array.isArray(repositories.body)) {
    throw new Error(`Could not list the repositories of ${owner}: HTTP ${repositories.status}`);
  }
  state.repositories = {};
  for (const { name } of repositories.body) {
    state.repositories[name] = await readRepository(get, each, `/repos/${owner}/${name}`);
  }
  return stable(state);
}

async function readRepository(get, each, base) {
  const record = await each(base, REPOSITORY_READS);
  for (const field of ['description', 'homepage']) {
    if (record.settings[field] === null) record.settings[field] = '';
  }
  record.rulesetDetail = {};
  for (const ruleset of listOf(record.rulesets)) {
    record.rulesetDetail[ruleset.name] = await get(`${base}/rulesets/${ruleset.id}`);
  }
  record.protection = {};
  for (const branch of listOf(record.branches)) {
    if (!branch.protected) continue;
    record.protection[branch.name] = await get(
      `${base}/branches/${encodeURIComponent(branch.name)}/protection`,
    );
  }
  record.environmentDetail = {};
  for (const environment of listOf(record.environments, 'environments')) {
    const path = `${base}/environments/${encodeURIComponent(environment.name)}`;
    record.environmentDetail[environment.name] = await each(path, {
      patterns: '/deployment-branch-policies',
      apps: '/deployment_protection_rules',
      variables: '/variables',
    });
  }
  return record;
}

function listOf(answer, key) {
  const list = key === undefined ? answer : answer?.[key];
  return Array.isArray(list) ? list : [];
}

/**
 * The paths at which two snapshots differ. Objects are walked, and an array
 * that differs is named as a whole, so a path holds no list content.
 */
export function compareSnapshots(before, after, path = []) {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  const walkable = (value) => value && typeof value === 'object' && !Array.isArray(value);
  if (!walkable(before) || !walkable(after)) return [path];
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return keys.flatMap((key) => compareSnapshots(before[key], after[key], [...path, key]));
}
