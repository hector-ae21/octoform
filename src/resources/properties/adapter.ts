/** The custom property values of a repository. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { omitting, sortedEntries, stated, unreadOmission } from '../adoption.js';
import { describePropertyValue, isCleared, samePropertyValue } from './comparison.js';
import { readRepositoryProperties } from './read.js';
import { applyPropertyValues } from './values.js';
import { blockedBy } from '../diagnostics.js';
import type {
  ChangeProposal,
  Omission,
  PlanOptions,
  PolicySet,
  PropertyValue,
  ResourceAdapter,
} from '../../types/index.js';

type Declared = NonNullable<PolicySet['properties']>;

interface Observed {
  propertyValues: Record<string, string | string[]>;
}

interface Payload {
  property: string;
  value: PropertyValue | null;
}

/**
 * Custom property values, which exist only on an organization's repositories.
 *
 * A value that drives anything else — octoform's own repository types, an
 * organization ruleset that targets by property — changes what governs the
 * repository, which is why these are not filed as plain metadata.
 */
function planProperties(
  declared: NonNullable<PolicySet['properties']>,
  existing: Record<string, string | string[]> | undefined,
  options: PlanOptions,
): Array<ChangeProposal<Payload>> {
  const changes: Array<ChangeProposal<Payload>> = [];
  for (const [name, wanted] of Object.entries(declared)) {
    if (!isManaged(wanted)) continue;
    const key = `properties.${name}`;

    if (options.ownerKind === 'user') {
      changes.push({
        key,
        from: null,
        to: describePropertyValue(wanted),
        ...blockedBy(
          'unsupported.owner-kind',
          'custom properties are defined by an organization, and a personal account has none to set',
        ),
      });
      continue;
    }

    if (existing === undefined) {
      changes.push({
        key,
        from: UNREADABLE,
        to: describePropertyValue(wanted),
        ...blockedBy('read.incomplete', 'could not read the current custom property values'),
      });
      continue;
    }

    const current = existing[name];
    if (samePropertyValue(current, wanted)) continue;

    changes.push({
      key,
      from: describePropertyValue(current),
      to: describePropertyValue(isCleared(wanted) ? undefined : wanted),
      payload: { property: name, value: isCleared(wanted) ? null : wanted },
    });
  }
  return changes;
}

export const properties: ResourceAdapter<'repository', Declared, Observed, Payload> = {
  id: 'properties',
  async adopt({ octokit, owner, ownerKind, repo }) {
    if (ownerKind !== 'org') return {};
    const omitted: Omission[] = [];
    const values = await readRepositoryProperties(
      octokit,
      owner,
      repo.name,
      omitting(omitted, 'properties'),
    );
    if (values === undefined && omitted.length === 0) omitted.push(unreadOmission('properties'));
    const held = stated(Object.fromEntries(sortedEntries(values ?? {})));
    return {
      ...(Object.keys(held).length > 0 ? { policy: { properties: held as Declared } } : {}),
      omitted,
    };
  },
  scope: 'repository',
  keys: ['properties.'],
  after: [],
  requires: [
    {
      dependent: 'properties.',
      requires: 'organization.properties.',
      because: 'it sets a property whose definition was not changed',
    },
  ],

  declared: (policy) => policy.properties || undefined,

  observe: {
    parts: ['propertyValues'],
    async read({ octokit, owner, repo, failed, known }) {
      if (known?.propertyValues) return { propertyValues: known.propertyValues };
      const values = await readRepositoryProperties(octokit, owner, repo.name, (error) =>
        failed?.('properties.', error),
      );
      return { propertyValues: values ?? UNREADABLE };
    },
  },

  plan({ declared, observed, options }) {
    const existing = observed.propertyValues;
    return planProperties(declared, existing === UNREADABLE ? undefined : existing, options).map(
      (change) => ({ ...change, risk: 'sensitive' as const }),
    );
  },

  apply({ octokit, owner, repo }, changes) {
    return applyPropertyValues(
      octokit,
      owner,
      changes.map((change) => ({ ...change, repo })),
    );
  },

  applyAcrossRepositories({ octokit, owner }, changes) {
    return applyPropertyValues(octokit, owner, [...changes]);
  },
};
