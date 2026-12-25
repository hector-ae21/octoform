/**
 * Comparing and indexing the names GitHub treats without case: logins,
 * organization names, team slugs and repository names.
 */

/** The form two spellings of the same name share. */
export function nameKey(name: string): string {
  return name.toLowerCase();
}

/** Whether two spellings name the same thing. */
export function sameName(left: string, right: string): boolean {
  return nameKey(left) === nameKey(right);
}

/** Whether a login is the bot account of an app, which no person can hold. */
export function isBotLogin(login: string): boolean {
  return nameKey(login).endsWith('[bot]');
}

/** The spelling a list holds for a name, when it holds the name at all. */
export function findName(names: Iterable<string>, name: string): string | undefined {
  for (const candidate of names) {
    if (sameName(candidate, name)) return candidate;
  }
  return undefined;
}

/** Whether a list holds a name, in any spelling. */
export function includesName(names: Iterable<string>, name: string): boolean {
  return findName(names, name) !== undefined;
}

/** The entry a record holds for a name, under the spelling the record uses. */
export function entryNamed<T>(
  record: Readonly<Record<string, T>> | undefined,
  name: string,
): [string, T] | undefined {
  if (!record) return undefined;
  const key = Object.hasOwn(record, name) ? name : findName(Object.keys(record), name);
  return key === undefined ? undefined : [key, record[key] as T];
}

/** Each name once, in the first spelling it was written in. */
export function uniqueNames(names: Iterable<string>): string[] {
  const found = new Map<string, string>();
  for (const name of names) {
    if (!found.has(nameKey(name))) found.set(nameKey(name), name);
  }
  return [...found.values()];
}

/**
 * The `owner/name` GitHub answered with when asked for one repository, if it
 * is another one: a name a repository was renamed or transferred from is
 * redirected to where it is now.
 *
 * @param answer - The repository GitHub returned.
 * @param owner - The owner asked for.
 * @param name - The name asked for.
 */
export function movedTo(answer: unknown, owner: string, name: string): string | undefined {
  const {
    full_name: fullName,
    owner: holder,
    name: given,
  } = answer as { full_name?: string; owner?: { login?: string }; name?: string };
  const now = fullName ?? (holder?.login && given ? `${holder.login}/${given}` : undefined);
  return now === undefined || sameName(now, `${owner}/${name}`) ? undefined : now;
}
