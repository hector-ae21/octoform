/** The custom properties an organization defines, read back as configuration. */

import { omitting, sortedEntries, stated } from '../adoption.js';
import { readPropertyDefinitions } from './schema.js';
import type {
  Adoption,
  AdoptionContexts,
  Omission,
  OrganizationPolicy,
  PropertyDefinition,
} from '../../types/index.js';

export async function adoptPropertyDefinitions({
  octokit,
  owner,
}: AdoptionContexts['organization']): Promise<Adoption<OrganizationPolicy>> {
  const omitted: Omission[] = [];
  const held = await readPropertyDefinitions(
    octokit,
    owner,
    omitting(omitted, 'organization.properties'),
  );
  const properties: Record<string, PropertyDefinition> = {};
  for (const [name, definition] of sortedEntries(held ?? {})) {
    if (definition.source_type === 'enterprise') continue;
    if (definition.regex !== undefined) {
      omitted.push({
        family: `organization.properties.${name}`,
        reason: 'it has a pattern octoform does not model',
      });
      continue;
    }
    const { value_type, description, required, default_value, allowed_values } = definition;
    const { values_editable_by, require_explicit_values } = definition;
    properties[name] = {
      value_type,
      ...stated({
        description,
        required,
        default_value,
        allowed_values,
        values_editable_by,
        require_explicit_values,
      }),
    } as PropertyDefinition;
  }

  return { ...(Object.keys(properties).length > 0 ? { policy: { properties } } : {}), omitted };
}
