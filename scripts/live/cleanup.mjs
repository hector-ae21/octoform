import { LISTED_SETTINGS, REPOSITORY_RESTORERS, readOrganizationSettings } from './settings.mjs';
import { sameName } from './names.mjs';

/** Removal order: what refers to something else goes before it. */
const ORDER = [
  'organizationRuleset',
  'ruleset',
  'protection',
  'environment',
  'variable',
  'label',
  'milestone',
  'organizationVariable',
  'runnerGroup',
  'property',
  'team',
];

/** A resource that is not there, or that the plan of the account does not offer. */
const GONE = [404];

const REMOVE = {
  organizationRuleset: (github, { owner }, name) =>
    removeListed(github, `/orgs/${owner}/rulesets`, name, (found) => found.id),
  ruleset: (github, { owner, repo }, name) =>
    removeListed(github, `/repos/${owner}/${repo}/rulesets`, name, (found) => found.id),
  protection: (github, { owner, repo }, name) =>
    github.write(
      'DELETE',
      `/repos/${owner}/${repo}/branches/${encodeURIComponent(name)}/protection`,
      undefined,
      GONE,
    ),
  environment: (github, { owner, repo }, name) =>
    github.write(
      'DELETE',
      `/repos/${owner}/${repo}/environments/${encodeURIComponent(name)}`,
      undefined,
      GONE,
    ),
  variable: (github, { owner, repo }, name) =>
    github.write('DELETE', `/repos/${owner}/${repo}/actions/variables/${name}`, undefined, GONE),
  label: (github, { owner, repo }, name) =>
    github.write(
      'DELETE',
      `/repos/${owner}/${repo}/labels/${encodeURIComponent(name)}`,
      undefined,
      GONE,
    ),
  milestone: (github, { owner, repo }, name) =>
    removeListed(
      github,
      `/repos/${owner}/${repo}/milestones`,
      name,
      (found) => found.number,
      '?state=all',
      'title',
    ),
  organizationVariable: (github, { owner }, name) =>
    github.write('DELETE', `/orgs/${owner}/actions/variables/${name}`, undefined, GONE),
  runnerGroup: (github, { owner }, name) =>
    removeListed(
      github,
      `/orgs/${owner}/actions/runner-groups`,
      name,
      (found) => found.id,
      '',
      'name',
      'runner_groups',
    ),
  property: (github, { owner }, name) =>
    github.write('DELETE', `/orgs/${owner}/properties/schema/${name}`, undefined, GONE),
  team: (github, { owner }, name) =>
    github.write('DELETE', `/orgs/${owner}/teams/${name}`, undefined, GONE),
};

async function removeListed(github, path, name, id, query = '', field = 'name', key = undefined) {
  const { status, body } = await github.read(`${path}${query}`);
  if (status === 404) return;
  if (status !== 200) throw new Error(`Could not list ${path}: HTTP ${status}`);
  const list = key === undefined ? body : body[key];
  const found = list.find((entry) => sameName(entry[field], name));
  if (found) await github.write('DELETE', `${path}/${id(found)}`, undefined, GONE);
}

/**
 * Remove the resources recorded in the ledger and put the touched settings
 * back, straight through the API. Every step is attempted. An organization
 * setting that still holds its original value is not written, so that a write
 * GitHub refused is not reported as left behind.
 *
 * @returns What could not be removed or restored.
 */
export async function cleanup(github, context, ledger) {
  const left = [];
  const attempt = async (what, task) => {
    try {
      await task();
    } catch (error) {
      left.push(`${what}: ${error.message}`);
    }
  };

  const resources = ledger
    .resources()
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  for (const { kind, name } of resources) {
    await attempt(`${kind} ${name}`, () => REMOVE[kind](github, context, name));
  }
  let now = {};
  if (ledger.settings().length > 0) {
    await attempt('reading the organization settings', async () => {
      now = await readOrganizationSettings(github, context.owner);
    });
  }
  for (const key of ledger.settings()) {
    const setting = LISTED_SETTINGS.find((entry) => entry.key === key);
    if (!setting) {
      left.push(`${key}: no way back is known for this setting`);
      continue;
    }
    const original = setting.read(context);
    if (setting.read({ organization: now }) === original) continue;
    await attempt(key, () => setting.write(github, context, original));
  }
  for (const group of ledger.repository()) {
    await attempt(`repository ${group}`, () => REPOSITORY_RESTORERS[group](github, context));
  }
  return left;
}
