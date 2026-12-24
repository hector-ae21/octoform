import type { Octokit } from '@octokit/rest';
import { applyOrganization, applyRepository } from '../resources/engine.js';
import { RESOURCES } from '../resources/index.js';
import type { AppliedChange, Change } from '../types/index.js';

export { applyPropertyValues } from '../resources/properties/values.js';
export type { AppliedChange } from '../types/index.js';

/**
 * Apply every change `plan` found for one repository that is not blocked.
 *
 * Grouped by the endpoint each key actually belongs to, not one call per
 * setting: everything that fits in the repository PATCH body — features,
 * merge options, description, homepage, and the two security_and_analysis
 * toggles, which GitHub nests inside the same PATCH rather than exposing
 * separately — goes in a single request. Enabling five such settings costs
 * one API call, not five. Everything else has an endpoint of its own.
 *
 * Each group succeeds or fails together: if the one PATCH request for a
 * repository's settings fails, every change bundled into it is reported as
 * failed with the same reason, since none of them actually happened.
 *
 * Order is deliberate where it matters. The default branch is renamed before
 * anything that could name a branch, so a ruleset or a seeded file lands
 * against the name the configuration actually declares. Unarchiving comes
 * before everything, and archiving after everything, because on either side of
 * those the repository accepts no writes at all.
 *
 * Once a rename of the repository succeeds, every later request uses the new
 * name. The results keep the name and ids the changes were planned with.
 */
export async function applyRepoChanges(
  octokit: Octokit,
  owner: string,
  repo: string,
  planned: Change[],
): Promise<AppliedChange[]> {
  return applyRepository(RESOURCES, { octokit, owner }, repo, planned);
}

/**
 * Apply every organisation change that is not blocked.
 *
 * The settings all live on one object and are written through one PATCH, so
 * that group succeeds or fails together — the same rule the repository
 * settings body already follows, and reported the same way, since none of them
 * happened if the request did not.
 *
 * Custom property definitions are the exception, and not by preference: each
 * one has its own endpoint. One request each also means one outcome each.
 *
 * Teams are the first thing at this level that can depend on another thing at
 * this level, so they go through the dependency graph rather than a written
 * order: a child team is attempted after the parent this run is creating, and
 * a child whose parent failed is blocked instead of sent somewhere that does
 * not exist.
 */
export async function applyOrganizationChanges(
  octokit: Octokit,
  owner: string,
  planned: Change[],
): Promise<AppliedChange[]> {
  return applyOrganization(
    RESOURCES,
    { octokit, owner },
    planned.filter((change) => change.key.startsWith('organization.')),
  );
}
