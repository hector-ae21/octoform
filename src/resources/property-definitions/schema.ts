/** Reading, writing and removing custom property definitions. */

import type { Octokit } from '@octokit/rest';
import { readDefinition } from './model.js';
import type { ExistingProperty, OnReadError } from '../../types/index.js';

/**
 * Every custom property the organization defines, by name.
 *
 * Returns nothing rather than an empty map when the listing fails: an empty
 * map would say "this property does not exist yet" about properties that do,
 * and creating one over the other is how a definition loses the fields nobody
 * declared.
 *
 * @deprecated Use {@link plan}, which reads what its policy declares.
 */
export async function readPropertyDefinitions(
  octokit: Octokit,
  org: string,
  onError?: OnReadError,
): Promise<Record<string, ExistingProperty> | undefined> {
  try {
    const pages = await octokit.paginate('GET /orgs/{org}/properties/schema', {
      org,
      per_page: 100,
    });
    const definitions: Record<string, ExistingProperty> = {};
    for (const raw of pages as Array<Record<string, unknown>>) {
      const definition = readDefinition(raw);
      if (definition) definitions[definition.name] = definition;
    }
    return definitions;
  } catch (error) {
    onError?.(error);
    return undefined;
  }
}

/**
 * Create or replace one custom property definition.
 *
 * The body is built by the caller from the definition that already stands.
 * GitHub does not document what an omitted field becomes, so everything is
 * sent back.
 *
 * @deprecated Use {@link applyOrganizationChanges} with the changes of a plan.
 */
export async function putPropertySchema(
  octokit: Octokit,
  org: string,
  property: string,
  body: Record<string, unknown>,
): Promise<void> {
  /**
   * The route is held in a variable so its typing does not fix the body's
   * shape here. It is built by the caller from the definition that stands, and
   * the bundled types for this endpoint predate `url` as a value type.
   */
  const route: string = 'PUT /orgs/{org}/properties/schema/{custom_property_name}';
  await octokit.request(route, { org, custom_property_name: property, ...body });
}

/**
 * Remove a definition, and with it the value every repository had for it.
 *
 * @deprecated Use {@link applyOrganizationChanges} with the changes of a plan.
 */
export async function deletePropertySchema(
  octokit: Octokit,
  org: string,
  property: string,
): Promise<void> {
  await octokit.request('DELETE /orgs/{org}/properties/schema/{custom_property_name}', {
    org,
    custom_property_name: property,
  });
}
