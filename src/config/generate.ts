/**
 * The configuration `init` writes: what goes to `defaults`, the order of the
 * keys, the comments, and the values that cannot be written.
 */

import { Document, Scalar, YAMLMap } from 'yaml';
import { printable } from '../report/format.js';
import { findCredentialShapedValue } from './credential-scan.js';
import { SCALAR_GROUPS } from '../resources/settings/keys.js';
import { OWNER_BLOCK } from './shape.js';
import type {
  GeneratedConfig,
  InitOmission,
  ObjectShape,
  Omission,
  OwnerBlock,
  PolicySet,
  ValueShape,
} from '../types/index.js';

/** Settings that describe one repository, however many share them. */
const PER_REPOSITORY = new Set(['repo.description', 'repo.visibility']);

/** Text safe to put in a comment or a message: one line, without tokens. */
function safe(text: string): string {
  return findCredentialShapedValue(text) === undefined
    ? printable(text)
    : '(text that looks like a token)';
}

const tokenLike = (value: unknown): boolean => findCredentialShapedValue(value) !== undefined;

/**
 * A copy without whatever looks like a token, which a configuration file cannot
 * hold. A list of texts that has one is left out whole, and an entry of a list
 * that has one is left out alone.
 *
 * @param value - A policy, or a part of one.
 * @param family - The key the value is under, for what is omitted.
 */
export function withoutTokens<Value>(value: Value, family: string, omitted: Omission[]): Value {
  const omit = (at: string): void => {
    omitted.push({ family: at, reason: 'holds a value that looks like a token' });
  };
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (!tokenLike(item)) return [item];
      omit(family);
      return [];
    }) as Value;
  }
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, held]) => {
      const at = `${family}.${key}`;
      if (tokenLike({ [key]: true })) {
        omit(family);
        return [];
      }
      const scalarList = Array.isArray(held) && held.every((item) => typeof item !== 'object');
      if ((typeof held === 'string' || scalarList) && tokenLike(held)) {
        omit(at);
        return [];
      }
      return [[key, withoutTokens(held, at, omitted)]];
    }),
  ) as Value;
}

/** The value with the keys of each object in the order the configuration declares them. */
function ordered(value: unknown, shape: ValueShape): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (shape.kind === 'object') return orderedObject(value as object, shape.of());
  if (shape.kind === 'object-list') {
    return (value as object[]).map((item) => orderedObject(item, shape.of()));
  }
  if (shape.kind === 'map') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, held]) => [key, ordered(held, shape.of())]),
    );
  }
  return value;
}

function orderedObject(value: object, shape: ObjectShape): object {
  const held = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(shape.fields).flatMap(([key, field]) =>
      held[key] === undefined ? [] : [[key, ordered(held[key], field.shape)]],
    ),
  );
}

/**
 * Move to `defaults` the scalar settings that every repository declares alike.
 *
 * @param repositories - The policy of each repository, which is not changed.
 */
function grouped(repositories: ReadonlyMap<string, PolicySet>): {
  defaults: Record<string, Record<string, unknown>>;
  repos: Map<string, Record<string, unknown>>;
} {
  type Groups = Record<string, Record<string, unknown> | undefined>;
  const repos = new Map(
    [...repositories].map(([name, policy]) => [name, structuredClone(policy) as Groups]),
  );
  const defaults: Record<string, Record<string, unknown>> = {};
  const [first, ...others] = [...repos.values()];
  for (const group of SCALAR_GROUPS) {
    for (const [key, value] of Object.entries(first?.[group] ?? {})) {
      if (value !== null && typeof value === 'object') continue;
      if (PER_REPOSITORY.has(`${group}.${key}`)) continue;
      if (!others.every((policy) => policy[group]?.[key] === value)) continue;
      (defaults[group] ??= {})[key] = value;
      for (const policy of repos.values()) delete policy[group]?.[key];
    }
  }
  for (const policy of repos.values()) {
    for (const group of SCALAR_GROUPS) {
      if (policy[group] && Object.keys(policy[group]).length === 0) delete policy[group];
    }
  }
  return { defaults, repos };
}

/** A comment text broken into lines, at its spaces. */
function wrapped(text: string): string {
  return text.replace(/(.{1,92})(?: |$)/g, '\n $1').slice(1);
}

/** The comment lines saying what was left out, one for each distinct omission. */
function omissionLines(omitted: readonly InitOmission[]): string {
  return [
    ...new Set(
      omitted.map(({ family, reason }) => wrapped(`Left out ${safe(family)}: ${safe(reason)}`)),
    ),
  ].join('\n');
}

function commentKey(map: unknown, key: string, comment: string): void {
  if (!(map instanceof YAMLMap) || !comment) return;
  const pair = map.items.find((item) => (item.key as Scalar).value === key);
  if (pair) (pair.key as Scalar).commentBefore = comment;
}

function header({ archived, unread }: GeneratedConfig, plan: string): string {
  const lines = [
    ' Generated by octoform init.',
    ` Review it, then run: ${safe(plan)}`,
    ' Not generated: secrets, variables, Pages, files, deploy keys, Copilot, Dependabot,',
    ' Codespaces, interaction limits, security configurations, runner groups and branches',
    ' to ensure.',
    ' Classic branch protection is read from the default branch of each repository only.',
  ];
  if (archived.length > 0) {
    lines.push(wrapped(`Archived repositories, left out: ${archived.map(safe).join(', ')}`));
  }
  for (const { repository, message } of unread) {
    lines.push(wrapped(`Not read, left out: ${safe(repository)}: ${safe(message)}`));
  }
  return lines.join('\n');
}

/**
 * The generated file.
 *
 * @param owner - The account the file is for.
 * @param content - What it declares and what it leaves out.
 * @param options - With `shared`, what every repository declares alike goes to
 *   `defaults`, which also governs repositories created later. `plan` is the
 *   command the header says to run next.
 */
export function renderGenerated(
  owner: string,
  content: GeneratedConfig,
  options: { shared: boolean; plan: string },
): string {
  const block = OWNER_BLOCK.fields;
  const names = [...content.repositories.keys()].sort((a, b) => a.localeCompare(b));
  const { defaults, repos } =
    options.shared && names.length > 1
      ? grouped(content.repositories)
      : { defaults: {}, repos: content.repositories as Map<string, object> };
  const declared = {
    ...(content.organization && Object.keys(content.organization).length > 0
      ? { organization: content.organization }
      : {}),
    ...(Object.keys(defaults).length > 0 ? { defaults } : {}),
    ...(names.length > 0
      ? { repos: Object.fromEntries(names.map((name) => [name, repos.get(name) ?? {}])) }
      : {}),
  } as OwnerBlock;
  const owned = Object.fromEntries(
    Object.entries(block).flatMap(([key, field]) => {
      const held = (declared as Record<string, unknown>)[key];
      if (held === undefined) return [];
      return key === 'repos'
        ? [
            [
              key,
              Object.fromEntries(
                Object.entries(held as Record<string, object>).map(([name, policy]) => [
                  name,
                  orderedObject(policy, (block['defaults']?.shape as { of(): ObjectShape }).of()),
                ]),
              ),
            ],
          ]
        : [[key, ordered(held, field.shape)]];
    }),
  );

  const document = new Document(
    { version: 1, owners: { [owner]: owned } },
    { aliasDuplicateObjects: false },
  );
  document.commentBefore = header(content, options.plan);

  const ownersMap = document.getIn(['owners'], true);
  const ownerMap = document.getIn(['owners', owner], true);
  const reposMap = document.getIn(['owners', owner, 'repos'], true);
  const ofOwner = content.omitted.filter(({ repository }) => repository === undefined);
  if (content.organization && Object.keys(content.organization).length > 0) {
    commentKey(ownerMap, 'organization', omissionLines(ofOwner));
  } else {
    commentKey(ownersMap, owner, omissionLines(ofOwner));
  }
  for (const name of names) {
    commentKey(
      reposMap,
      name,
      omissionLines(content.omitted.filter(({ repository }) => repository === name)),
    );
  }

  return document.toString({ lineWidth: 0 });
}
