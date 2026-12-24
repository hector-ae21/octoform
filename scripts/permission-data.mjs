/**
 * Reads GitHub's fine-grained permission data, as github/docs publishes it, for
 * the routes a register names.
 */

/**
 * The permissions GitHub lists for each of the given routes, keyed by the route
 * as the register writes it. A route the data does not name has no entry.
 * Path parameter names are ignored when matching, because the two sources do
 * not always agree on them.
 */
export function routePermissionData(data, routes) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('GitHub permission data has no category mapping');
  }
  const listed = new Map();
  for (const [category, section] of Object.entries(data)) {
    if (!Array.isArray(section?.permissions)) {
      throw new Error(`GitHub permission category has no permission list: ${category}`);
    }
    for (const entry of section.permissions) {
      const key = shape(`${entry.verb.toUpperCase()} ${entry.requestPath}`);
      const found = listed.get(key) ?? new Map();
      found.set(`${category}:${entry.access}`, {
        permission: category,
        access: entry.access,
        additionalPermissions: Boolean(entry['additional-permissions']),
      });
      listed.set(key, found);
    }
  }

  const result = new Map();
  for (const route of [...routes].sort()) {
    const found = listed.get(shape(route));
    if (!found) continue;
    result.set(
      route,
      [...found.keys()].sort().map((key) => found.get(key)),
    );
  }
  return result;
}

function shape(route) {
  return route.replace(/\{[^}]+\}/g, '{}');
}
