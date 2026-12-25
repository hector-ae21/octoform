/** The custom properties an organization defines. */

import { UNREADABLE } from '../../config/sentinels.js';
import { drafted } from '../drafts.js';
import { attempt } from '../outcomes.js';
import { planDefinitions } from './plan.js';
import { deletePropertySchema, putPropertySchema, readPropertyDefinitions } from './schema.js';
import { adoptPropertyDefinitions } from './adopt.js';
import type { ExistingProperty, OrganizationPolicy, ResourceAdapter } from '../../types/index.js';

type Declared = NonNullable<OrganizationPolicy['properties']>;

interface Observed {
  properties: Record<string, ExistingProperty>;
}

interface Payload {
  property: string;
  body?: Record<string, unknown>;
  remove?: boolean;
}

export const propertyDefinitions: ResourceAdapter<'organization', Declared, Observed, Payload> = {
  id: 'property_definitions',
  adopt: adoptPropertyDefinitions,
  scope: 'organization',
  keys: ['organization.properties.'],
  after: [],
  requires: [],

  declared: (policy) => policy.properties || undefined,

  observe: {
    parts: ['properties'],
    async read({ octokit, owner, failed }) {
      const found = await readPropertyDefinitions(octokit, owner, (error) =>
        failed?.('organization.properties.', error),
      );
      return { properties: found ?? UNREADABLE };
    },
  },

  plan({ declared, observed, options }) {
    const existing = observed.properties;
    return drafted<Payload>((draft) =>
      planDefinitions(
        options.ownerKind,
        existing === UNREADABLE ? undefined : existing,
        { properties: declared },
        draft,
      ),
    );
  },

  async apply({ octokit, owner }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          const { payload } = change;
          if (!payload) throw new Error('no property definition to write');
          if (payload.remove) {
            await deletePropertySchema(octokit, owner, payload.property);
            return;
          }
          await putPropertySchema(octokit, owner, payload.property, payload.body ?? {});
        }),
      );
    }
    return outcomes;
  },
};
