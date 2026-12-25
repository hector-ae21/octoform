import { ORGANIZATION_RULESET, TEST_NAME, VARIABLE_NAME, sameName } from './names.mjs';
import { usableSettings } from './settings.mjs';

/** Changes to the test repository that would move it out of reach of the cleanup. */
const FORBIDDEN = ['repo.name', 'repo.visibility', 'repo.archived'];

/**
 * Whether a planned change stays inside what the suite may write: the test
 * repository, a resource of a test name, or a listed organization setting.
 */
export function isAllowed(change, context) {
  if (change.repo !== undefined && change.repo !== null) {
    return sameName(change.repo, context.repo) && !FORBIDDEN.includes(change.key);
  }
  const key = String(change.key).toLowerCase();
  if (usableSettings(context).some((setting) => setting.key === change.key)) {
    return change.operation !== 'delete';
  }
  const name = TEST_NAME.toLowerCase();
  const variable = `organization.actions.variables.${VARIABLE_NAME}`.toLowerCase();
  const group = `organization.actions.runner_groups.${name}`;
  return (
    [
      `organization.properties.${name}`,
      `organization.teams.${name}`,
      `organization.rulesets.${ORGANIZATION_RULESET}`,
      `organization.membership.${name}.${context.actor.toLowerCase()}`,
      variable,
      `${variable}.repositories`,
      group,
      `${group}.repositories`,
      `${group}.workflows`,
    ].includes(key) ||
    (key.startsWith('organization.roles.') && key.endsWith(`.teams.${name}`))
  );
}

/**
 * Refuse a plan holding any change outside what the suite may write, and a
 * policy whose organization ruleset could reach another repository.
 *
 * @throws Error before anything is written.
 */
export function guard(changes, context, policy) {
  const outside = changes.filter((change) => !isAllowed(change, context));
  const rulesets = policy?.owners?.[context.owner]?.organization?.rulesets ?? [];
  const wide = rulesets.filter(
    (ruleset) =>
      JSON.stringify(ruleset.repositories) !== JSON.stringify({ include: [context.repo] }),
  );
  if (outside.length === 0 && wide.length === 0) return;
  throw new GuardError(
    [
      ...outside.map((change) => `${change.repo ?? '(organization)'} ${change.key}`),
      ...wide.map((ruleset) => `organization ruleset ${ruleset.name} is not limited`),
    ].join(', '),
  );
}

/** A plan the guard refused. */
export class GuardError extends Error {
  constructor(what) {
    super(`The guard refused to write: ${what}`);
    this.name = 'GuardError';
  }
}
