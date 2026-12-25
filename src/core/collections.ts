/**
 * What the named collections a repository carries have in common.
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
