/**
 * What the named collections a repository carries have in common, and the
 * comparison of custom property values.
 *
 * Each entry of a collection has a human name that is also the only handle a
 * configuration can address it by, and each of those names can be changed on
 * GitHub without the thing itself being replaced. So a declared name that does
 * not match anything is ambiguous — a new entry, or an old one somebody
 * renamed — and guessing wrong destroys work: recreating a label loses it from
 * every issue it was on.
 *
 * `rename_from` resolves that ambiguity the way the repository and default
 * branch renames already do. It is the configuration saying which old name it
 * expects, so the rename only fires when it was actually anticipated.
 */

/**
 * The existing entry a declared one refers to.
 *
 * The declared name wins when something already has it. Only when nothing does
 * is `rename_from` consulted, so a policy that renames `a` to `b` on a
 * repository that already has both leaves `a` alone rather than colliding two
 * entries into one.
 */
export function matchByName<T>(
  existing: ReadonlyMap<string, T>,
  name: string,
  renameFrom: readonly string[] | undefined,
): { entry: T; renamedFrom?: string } | undefined {
  const direct = existing.get(name);
  if (direct !== undefined) return { entry: direct };

  for (const old of renameFrom ?? []) {
    const found = existing.get(old);
    if (found !== undefined) return { entry: found, renamedFrom: old };
  }
  return undefined;
}

/**
 * Whether a stored property value already says what the policy declares.
 *
 * A multi-select is a set: GitHub returns its values in whatever order it
 * stored them, and a policy listing the same values in another order is not
 * asking for anything to change.
 */
export function samePropertyValue(
  current: string | string[] | undefined,
  declared: string | string[],
): boolean {
  if (isCleared(declared)) return current === undefined;
  if (Array.isArray(declared) || Array.isArray(current)) {
    const a = [
      ...(Array.isArray(current) ? current : current === undefined ? [] : [current]),
    ].sort();
    const b = [...(Array.isArray(declared) ? declared : [declared])].sort();
    return a.length === b.length && a.every((value, index) => value === b[index]);
  }
  return current === declared;
}

/**
 * Whether a declared value asks for the property to be unset.
 *
 * `null` already means "stop managing this" everywhere in the configuration,
 * so it cannot also mean "remove the value". An empty value is the same
 * absence a repository description uses, which is a convention the
 * configuration already has rather than a token invented here.
 */
export function isCleared(declared: string | string[]): boolean {
  return Array.isArray(declared) ? declared.length === 0 : declared === '';
}

/** A property value in one line, for the report. */
export function describePropertyValue(value: string | string[] | undefined): string | null {
  if (value === undefined) return null;
  return Array.isArray(value) ? value.join(', ') : value;
}
