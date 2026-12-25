/**
 * Converting a legacy single-owner configuration file to the multi-owner
 * shape, without changing what it means.
 *
 * Operates on the YAML document tree, not on parsed plain objects: moving
 * whole key/value pairs, rather than resolved values, is what keeps a
 * comment attached to the key it was written above. `imports` and `policies`
 * are left exactly where they are — only the owner-scoped keys move, because
 * they are the only ones whose meaning depends on which owner they belong to.
 */

import { external } from '../report/format.js';
import { Pair, Scalar, YAMLMap, parseDocument } from 'yaml';
import type { Document } from 'yaml';
import { ConfigError } from './resolve.js';
import { OWNER_BLOCK } from './shape.js';
import { yamlProblem } from './yaml.js';
import type { MigratedConfig } from '../types/index.js';

export type { MigratedConfig } from '../types/index.js';

const OWNER_SCOPED_KEYS = Object.keys(OWNER_BLOCK.fields);

/**
 * Migrate one file's raw content in memory. Never touches disk.
 *
 * Rejects a file that has already been migrated, or one that never declared
 * a single `owner` to migrate in the first place — both are reported as
 * errors rather than silently returning the input unchanged, so a caller
 * cannot mistake "nothing to do" for "it worked."
 */
export function migrateToMultiOwner(raw: string, sourcePath: string): MigratedConfig {
  const doc = parseSource(raw, sourcePath);

  if (!(doc.contents instanceof YAMLMap)) {
    throw new ConfigError(`${external(sourcePath)} is not a YAML mapping.`);
  }
  /**
   * Widened from the parser's own node types, which reject the synthetic
   * pairs this function builds below: those never had a source range to
   * begin with.
   */
  const root = doc.contents as YAMLMap;

  if (root.items.some((pair) => keyName(pair) === 'owners')) {
    throw new ConfigError(
      `${external(sourcePath)} already declares "owners" — it is already migrated.`,
    );
  }
  const ownerPair = root.items.find((pair) => keyName(pair) === 'owner');
  if (!ownerPair) {
    throw new ConfigError(
      `${external(sourcePath)} has no root "owner" — there is nothing to migrate.`,
    );
  }

  const owner = doc.get('owner');
  if (typeof owner !== 'string' || owner.length === 0) {
    throw new ConfigError(`${external(sourcePath)}: "owner" must be a non-empty string.`);
  }

  const insertAt = root.items.indexOf(ownerPair);
  const moved: Pair[] = [];
  root.items = root.items.filter((pair) => {
    const key = keyName(pair);
    if (key === 'owner') return false;
    if (OWNER_SCOPED_KEYS.includes(key ?? '')) {
      moved.push(pair);
      return false;
    }
    return true;
  });

  const ownerBlock = new YAMLMap();
  ownerBlock.items = moved;
  const owners = new YAMLMap();
  owners.set(owner, ownerBlock);
  const ownersKey = new Scalar('owners');
  root.items.splice(Math.min(insertAt, root.items.length), 0, new Pair(ownersKey, owners));

  let heir = ownersKey;
  if (!root.items.some((pair) => keyName(pair) === 'version')) {
    const versionKey = new Scalar('version');
    root.items.unshift(new Pair(versionKey, new Scalar(1)));
    if (insertAt === 0) heir = versionKey;
  }
  keepComments(ownerPair, heir);

  return { yaml: written(doc, raw, sourcePath), owner };
}

/**
 * Move an imported file's root `repos` block under the account it belongs to.
 *
 * The block is legal beside a root `owner` and rejected beside `owners`, so
 * once the root file is converted this one has to move too. It moves rather
 * than being rewritten, for the same reason the root conversion does: a moved
 * block keeps the comments written above its keys.
 *
 * The account comes from the root file, not from this one — an imported file
 * has no `owner` of its own, which is exactly why its repositories were
 * ambiguous in the first place.
 *
 * @param raw - Contents of the imported file.
 * @param owner - Account login the root file declares.
 * @param sourcePath - Path, for error messages.
 */
export function moveRepositoriesUnderOwner(
  raw: string,
  owner: string,
  sourcePath: string,
): MigratedConfig {
  const doc = parseSource(raw, sourcePath);
  if (!(doc.contents instanceof YAMLMap)) {
    throw new ConfigError(`${external(sourcePath)} is not a YAML mapping.`);
  }
  const root = doc.contents as YAMLMap;

  const reposPair = root.items.find((pair) => keyName(pair) === 'repos');
  if (!reposPair) {
    throw new ConfigError(
      `${external(sourcePath)} has no root "repos" — there is nothing to move.`,
    );
  }
  if (root.items.some((pair) => keyName(pair) === 'owners')) {
    throw new ConfigError(
      `${external(sourcePath)} already declares "owners" alongside a root "repos". Move the block by ` +
        `hand: octoform cannot tell which account those repositories belong to.`,
    );
  }

  const insertAt = root.items.indexOf(reposPair);
  root.items = root.items.filter((pair) => pair !== reposPair);

  const ownerBlock = new YAMLMap();
  ownerBlock.items = [reposPair];
  const owners = new YAMLMap();
  owners.set(owner, ownerBlock);
  root.items.splice(
    Math.min(insertAt, root.items.length),
    0,
    new Pair(new Scalar('owners'), owners),
  );

  return { yaml: written(doc, raw, sourcePath), owner };
}

/**
 * Whether a file binds policy to bare repository names at its own root.
 *
 * Legal beside a root `owner`, and rejected beside `owners`: once more than
 * one account can be in scope, a bare repository name identifies nothing. A
 * caller migrating a root file has to know whether any file it imports is in
 * that state, because converting the root alone would strand it.
 *
 * @param raw - Contents of one configuration file.
 */
export function declaresRootRepositories(raw: string): boolean {
  const doc = parseDocument(raw);
  return doc.errors.length === 0 && doc.contents instanceof YAMLMap && doc.contents.has('repos');
}

/** The document of one file, refused without its text when it is not YAML. */
function parseSource(raw: string, sourcePath: string): Document.Parsed {
  const doc = parseDocument(normalized(raw));
  const [error] = doc.errors;
  if (error) {
    throw new ConfigError(`${external(sourcePath)} is not valid YAML${yamlProblem(error)}.`);
  }
  return doc;
}

/** The comments of a removed pair, written above the key that takes its place. */
function keepComments(removed: Pair, heir: Scalar): void {
  const held = [removed.key, removed.value]
    .filter((node) => node instanceof Scalar)
    .flatMap((node) => [node.commentBefore, node.comment]);
  const comments = [...held, heir.commentBefore].filter((comment) => Boolean(comment));
  if (comments.length > 0) heir.commentBefore = comments.join('\n');
  if (removed.key instanceof Scalar && removed.key.spaceBefore) heir.spaceBefore = true;
}

/** The text without a byte order mark and with `\n` line endings. */
function normalized(raw: string): string {
  return raw.replace(/^\uFEFF/u, '').replace(/\r\n/g, '\n');
}

/**
 * The text of a changed document, keeping the byte order mark, line ending and
 * final newline of the original, with no line wrapped. The library's refusal
 * names an anchor, so it is replaced.
 */
function written(doc: Document, original: string, sourcePath: string): string {
  try {
    let text = doc.toString({ lineWidth: 0 });
    if (!original.endsWith('\n')) text = text.replace(/\n$/u, '');
    if (original.includes('\r\n')) text = text.replace(/\n/g, '\r\n');
    return original.startsWith('\uFEFF') ? `\uFEFF${text}` : text;
  } catch {
    throw new ConfigError(
      `${external(sourcePath)} cannot be written back as YAML: check that each alias follows its ` +
        `anchor. Nothing was written.`,
    );
  }
}

function keyName(pair: Pair): string | undefined {
  const key = pair.key;
  return key instanceof Scalar && typeof key.value === 'string' ? key.value : undefined;
}
