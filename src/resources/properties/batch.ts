/** Grouping the property values of several repositories into shared writes. */

import { canonical } from '../property-definitions/model.js';
import type { Change, PropertyValue } from '../../types/index.js';

/** How many repositories the organization-wide value endpoint takes at once. */
export const MAX_REPOSITORIES_PER_BATCH = 30;

/** One organization-wide write: the repositories it covers and why. */
export interface ValueBatch {
  repositories: string[];
  properties: Array<{ property_name: string; value: PropertyValue | null }>;
  changes: Change[];
}

/**
 * Group repository value changes into as few writes as the endpoint allows.
 *
 * Repositories travel together only when they are asking for exactly the same
 * values, because the request carries one list of properties for the whole
 * group. That makes a run over a hundred repositories of the same type cost
 * one request instead of a hundred.
 *
 * It also makes the outcome shared. GitHub does not say which repository it
 * objected to, so a failed batch is reported as a failure for every repository
 * in it — the alternative is guessing which one, and a governance tool that
 * guessed would be reporting fiction.
 *
 * @param changes - Planned changes whose key begins with `properties.`.
 * @param limit - Repositories per request; the documented maximum by default.
 */
export function batchPropertyValues(
  changes: Change[],
  limit: number = MAX_REPOSITORIES_PER_BATCH,
): ValueBatch[] {
  const perRepository = new Map<string, Change[]>();
  for (const change of changes) {
    if (change.repo === undefined) continue;
    const list = perRepository.get(change.repo) ?? [];
    list.push(change);
    perRepository.set(change.repo, list);
  }

  const groups = new Map<string, ValueBatch>();
  for (const [repository, held] of perRepository) {
    const properties = held
      .map((change) => {
        const payload = change.payload as { property: string; value: PropertyValue | null };
        return { property_name: payload.property, value: payload.value };
      })
      .sort((a, b) => a.property_name.localeCompare(b.property_name));

    const signature = canonical(properties);
    const group = groups.get(signature) ?? { repositories: [], properties, changes: [] };
    group.repositories.push(repository);
    group.changes.push(...held);
    groups.set(signature, group);
  }

  const batches: ValueBatch[] = [];
  for (const group of groups.values()) {
    for (let start = 0; start < group.repositories.length; start += limit) {
      const repositories = group.repositories.slice(start, start + limit);
      const covered = new Set(repositories);
      batches.push({
        repositories,
        properties: group.properties,
        changes: group.changes.filter((change) => covered.has(change.repo ?? '')),
      });
    }
  }
  return batches;
}
