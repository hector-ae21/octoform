/**
 * What a run has written, or is about to, so the cleanup removes exactly that.
 * Entries are recorded before the write is sent.
 */
export function createLedger() {
  const resources = new Map();
  const settings = new Set();
  const repository = new Set();

  const add = (kind, name) => resources.set(`${kind}\n${name.toLowerCase()}`, { kind, name });

  return {
    add,
    /** Record what a change that is about to be applied touches. */
    record(change) {
      const { key, repo } = change;
      const [first, second, third] = key.split('.');
      if (repo === undefined || repo === null) {
        if (first !== 'organization') return;
        if (second === 'properties') add('property', third);
        else if (second === 'teams' || second === 'membership') add('team', third);
        else if (second === 'rulesets') add('organizationRuleset', third);
        else if (second === 'actions' && third === 'variables') {
          add('organizationVariable', key.split('.')[3]);
        } else if (second === 'actions' && third === 'runner_groups') {
          add('runnerGroup', key.split('.')[3]);
        } else if (second !== 'roles') settings.add(key);
        return;
      }
      const name = key.slice(first.length + 1);
      if (first === 'environments') add('environment', second);
      else if (first === 'labels') add('label', name);
      else if (first === 'milestones') add('milestone', name);
      else if (first === 'rulesets') add('ruleset', name);
      else if (first === 'branch_protection') add('protection', name);
      else if (key.startsWith('actions.variables.')) add('variable', third);
      else if (key === 'actions.retention_days') repository.add('retention');
      else if (key.startsWith('actions.workflow_permissions.')) repository.add('workflow');
      else if (key === 'repo.topics') repository.add('topics');
      else if (['repo', 'features', 'merge'].includes(first)) repository.add('settings');
    },
    resources: () => [...resources.values()],
    settings: () => [...settings],
    repository: () => [...repository],
  };
}
