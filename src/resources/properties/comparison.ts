/** Comparing and showing custom property values. */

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
