/** Reading a configuration key such as `labels[good first issue].color`. */

import { external } from '../../report/format.js';
import { ENTRY_IDENTITY } from '../identity.js';
import { ConfigError, suggestion } from '../resolve.js';
import { OWNER_BLOCK, REPO_ENTRY } from '../shape.js';
import type {
  EditKey,
  EditStep,
  EntryIdentity,
  ObjectShape,
  ValueShape,
} from '../../types/index.js';

/** The name starting at a position, bracketed or bare, and where the text goes on after it. */
function nameAt(text: string, at: number): { name: string; end: number } {
  if (text[at] === '[') {
    const close = text.indexOf(']', at + 1);
    return close < 0 ? { name: '', end: at } : { name: text.slice(at + 1, close), end: close + 1 };
  }
  let end = at;
  while (end < text.length && !'.[]'.includes(text.charAt(end))) end += 1;
  return { name: text.slice(at, end), end };
}

/**
 * Split a key into its names. Dots separate them, and `[...]` takes a name as
 * it is written, which cannot hold a `]`.
 */
function names(text: string): string[] {
  const malformed = (why: string): ConfigError =>
    new ConfigError(`"${external(text)}" is not a key: ${why}.`);
  const found: string[] = [];
  let at = 0;
  while (at < text.length || found.length === 0) {
    if (found.length > 0 && text[at] !== '[') {
      if (text[at] !== '.')
        throw malformed('a "." or a "[" has to follow a "]", and names hold no "]"');
      at += 1;
      if (text[at] === '[') throw malformed('a "[" cannot follow a "."');
    }
    const { name, end } = nameAt(text, at);
    if (!name) throw malformed('a name is missing or a "[" is not closed');
    found.push(name);
    at = end;
  }
  return found;
}

/**
 * Resolve a key against the configuration shape.
 *
 * A key that starts with `organization` addresses the organization of an owner;
 * any other addresses the entry of one repository.
 *
 * @param text - The key as written.
 * @param repository - The repository, for a key of a repository entry.
 * @throws ConfigError when the key is malformed or declares nothing.
 */
export function parseEditKey(text: string, repository?: string): EditKey {
  const [first = '', ...rest] = names(text);
  const organization = first === 'organization';
  if (organization && repository !== undefined) {
    throw new ConfigError(
      `"${external(text)}" is a key of the organization, which takes no repository.`,
    );
  }
  if (!organization && !repository) {
    throw new ConfigError(`"${external(text)}" is a key of a repository, so it needs one.`);
  }

  const steps: EditStep[] = organization
    ? [{ kind: 'key', name: first }]
    : [
        { kind: 'key', name: 'repos' },
        { kind: 'key', name: repository as string, foldsCase: true },
      ];
  /** Indexes of the steps that are names the author chose. */
  const chosen = organization ? [] : [1];
  let shape: ValueShape = organization
    ? (OWNER_BLOCK.fields.organization as { shape: ValueShape }).shape
    : { kind: 'object', of: () => REPO_ENTRY };
  const remaining = organization ? rest : [first, ...rest];
  if (remaining.length === 0) {
    throw new ConfigError(`"${external(text)}" needs a key under it.`);
  }

  for (const name of remaining) {
    switch (shape.kind) {
      case 'object':
      case 'value-or-object': {
        const declared: ObjectShape = shape.of();
        const field = Object.hasOwn(declared.fields, name) ? declared.fields[name] : undefined;
        if (!field) {
          throw new ConfigError(
            `Unknown key "${external(name)}" in "${external(text)}".${suggestion(name, declared)}`,
            'config.unknown-key',
          );
        }
        steps.push({ kind: 'key', name });
        shape = field.shape;
        break;
      }
      case 'map':
        chosen.push(steps.length);
        steps.push({ kind: 'key', name, ...(shape.foldsCase ? { foldsCase: true } : {}) });
        shape = shape.of();
        break;
      case 'object-list': {
        const of: () => ObjectShape = shape.of;
        const identities: Readonly<Record<string, EntryIdentity>> = ENTRY_IDENTITY;
        const identity = identities[of().name];
        if (!identity) {
          throw new ConfigError(
            `"${external(text)}": the entries of that list have no name, so set the whole list.`,
          );
        }
        chosen.push(steps.length);
        steps.push({ kind: 'entry', name, identity });
        shape = { kind: 'object', of };
        break;
      }
      case 'any':
        steps.push({ kind: 'key', name });
        break;
      default:
        throw new ConfigError(
          `"${external(text)}": there is no key under "${external(steps.at(-1)?.name ?? '')}".`,
          'config.unknown-key',
        );
    }
  }

  const keep = Math.max(0, ...chosen.filter((index) => index < steps.length - 1).map((i) => i + 1));
  return { text, ...(organization ? {} : { repository }), steps, keep, shape };
}
