/** Checking that an edit of the text means the same once the files are merged. */

import { isDeepStrictEqual } from 'node:util';
import { entryNamed, nameKey } from '../../core/names.js';
import { resolvePolicy } from '../resolve.js';
import { applyEdit, isMapping, isNamed, keyOf, valueAt } from './data.js';
import type {
  EditOperation,
  EditStep,
  EffectInput,
  EffectProblem,
  OwnerScope,
  PolicySet,
  RepoState,
} from '../../types/index.js';

/**
 * Whether a resolved value holds everything that was asked for. A `null` asks
 * for nothing to be managed, which resolution can also express by leaving the
 * key out.
 */
function covers(held: unknown, wanted: unknown): boolean {
  if (wanted === null) return held === null || held === undefined;
  if (isMapping(wanted)) {
    return (
      isMapping(held) && Object.entries(wanted).every(([key, value]) => covers(held[key], value))
    );
  }
  if (Array.isArray(wanted)) {
    return (
      Array.isArray(held) &&
      held.length === wanted.length &&
      wanted.every((item, index) => covers(held[index], item))
    );
  }
  return held === wanted;
}

/**
 * A layer without what is at a path, nor the mappings, lists and unnamed entries
 * that only existed to hold it.
 */
function without(data: unknown, steps: readonly EditStep[]): unknown {
  const [step, ...rest] = steps;
  if (!step) return undefined;
  const nothing = (value: unknown): boolean =>
    (Array.isArray(value) && value.length === 0) ||
    (isMapping(value) && Object.keys(value).length === 0);
  if (step.kind === 'key') {
    if (!isMapping(data)) return data;
    const key = keyOf(Object.keys(data), step);
    if (key === undefined) return data;
    const next = rest.length === 0 ? undefined : without(data[key], rest);
    return Object.fromEntries(
      Object.entries(data).flatMap(([name, value]) =>
        name !== key ? [[name, value]] : next === undefined || nothing(next) ? [] : [[name, next]],
      ),
    );
  }
  if (!Array.isArray(data)) return data;
  return data.flatMap((entry) => {
    if (!isNamed(entry, step)) return [entry];
    if (rest.length === 0) return [];
    const next = without(entry, rest) as Record<string, unknown>;
    return Object.keys(next).every((field) => field === step.identity.field) ? [] : [next];
  });
}

/** Whether two layers are the same apart from what is at a path. */
function sameElsewhere(before: unknown, after: unknown, steps: readonly EditStep[]): boolean {
  const rest = (layer: unknown): unknown => {
    const left = without(layer, steps);
    return left === undefined ? {} : left;
  };
  return isDeepStrictEqual(rest(before), rest(after));
}

/** The steps up to the first list on a path, when the edit works inside one. */
function listPath(
  steps: readonly EditStep[],
  edit: EditOperation,
): readonly EditStep[] | undefined {
  const entry = steps.findIndex((step) => step.kind === 'entry');
  if (entry >= 0) return steps.slice(0, entry);
  return edit.op === 'add' || edit.op === 'remove' ? steps : undefined;
}

/** Whether a layer holds what was asked for at the path. */
function holds(
  before: unknown,
  after: unknown,
  steps: readonly EditStep[],
  edit: EditOperation,
): boolean {
  if (edit.op === 'unset') return true;
  const held = valueAt(after, steps);
  if (edit.op === 'set') return covers(held, edit.value);
  return isDeepStrictEqual(held, valueAt(applyEdit(before, steps, edit), steps));
}

/** The first repository other than the edited one, or other part of the owner, that differs. */
function changedOutside(
  before: OwnerScope,
  after: OwnerScope,
  repository: string | undefined,
): string | undefined {
  const parts = ['defaults', 'types', 'classify', 'audit', 'exclude'] as const;
  const part = parts.find((name) => !isDeepStrictEqual(before[name], after[name]));
  if (part) return part;
  if (repository !== undefined && !isDeepStrictEqual(before.organization, after.organization)) {
    return 'organization';
  }
  const names = new Set([...Object.keys(before.repos ?? {}), ...Object.keys(after.repos ?? {})]);
  const changed = [...names].find(
    (name) =>
      (repository === undefined || nameKey(name) !== nameKey(repository)) &&
      !isDeepStrictEqual(before.repos?.[name], after.repos?.[name]),
  );
  return changed === undefined ? undefined : `repos.${changed}`;
}

/**
 * Say whether an edit means what it says once every file is merged.
 *
 * For a key of a repository, the policy resolved for it may differ only at the
 * key and has to hold the wanted value there, and nothing else the owner
 * declares may change. For a key of the organization, the same holds of the
 * organization. After `unset`, a wider layer may give the key a value. A `type`
 * key is judged on the entry, since its meaning is to change the policy, and a
 * `policies` key only on what is outside the entry, for the same reason.
 *
 * Edits made together are judged together: what differs has to be at one of
 * their keys, and each has to hold what it asked for.
 *
 * @returns Nothing when it does, or why it does not.
 */
export function checkEffect(input: EffectInput): EffectProblem | undefined {
  const { before, after, key, edit, also = [] } = input;
  for (const one of [{ key, operation: edit }, ...also]) {
    const others = [{ key, operation: edit }, ...also]
      .filter((other) => other.key !== one.key)
      .map((other) => other.key.steps);
    const problem = checkOne({ ...input, key: one.key, edit: one.operation }, others);
    if (problem) return problem;
  }
  return undefined;
}

/** {@link checkEffect} for one key, leaving out what the other edits change. */
function checkOne(
  input: EffectInput,
  others: ReadonlyArray<readonly EditStep[]>,
): EffectProblem | undefined {
  const { before, after, key, edit, overriding } = input;
  const skip = key.repository === undefined ? 1 : 2;
  const rest = (layer: unknown): unknown =>
    others.reduce((held, steps) => without(held, steps.slice(skip)) ?? {}, layer);
  const outside = changedOutside(before, after, key.repository);
  if (outside !== undefined) return { reason: 'changes-other', where: outside };

  const overridden = (fallback: EffectProblem): EffectProblem =>
    overriding === undefined ? fallback : { reason: 'overridden', file: overriding };
  const repository = key.repository;
  const steps = key.steps.slice(repository === undefined ? 1 : 2);

  if (repository === undefined) {
    const [was, is] = [before.organization ?? {}, after.organization ?? {}];
    const elsewhere = sameElsewhere(rest(was), rest(is), steps);
    if (elsewhere && holds(was, is, steps, edit)) return undefined;
    const list = listPath(steps, edit);
    const replaced = list && !isDeepStrictEqual(was, is) && valueAt(was, list) !== undefined;
    if (replaced && overriding === undefined) {
      return { reason: 'hides-inherited', from: 'organization' };
    }
    return overridden(
      elsewhere ? { reason: 'not-applied' } : { reason: 'changes-other', where: 'organization' },
    );
  }

  const entry = entryNamed(before.repos, repository)?.[1];
  const next = entryNamed(after.repos, repository)?.[1];
  const [first] = steps;
  if (first?.name === 'policies') {
    return overriding === undefined ? undefined : { reason: 'overridden', file: overriding };
  }
  if (first?.name === 'type') {
    if (!sameElsewhere(entry ?? {}, next ?? {}, steps)) {
      return overridden({ reason: 'changes-other', where: `repos.${repository}` });
    }
    const wanted = edit.op === 'set' ? (edit.value ?? undefined) : undefined;
    return next?.type === wanted ? undefined : overridden({ reason: 'not-applied' });
  }

  const repo: RepoState = input.repo ?? {
    name: repository,
    visibility: 'private',
    archived: false,
    default_branch: 'main',
    description: null,
    homepage: null,
    topics: [],
  };
  const was: PolicySet = resolvePolicy(before, repo);
  const is: PolicySet = resolvePolicy(after, repo);
  const list = listPath(steps, edit);
  const hides =
    list !== undefined &&
    valueAt(entry ?? {}, list) === undefined &&
    valueAt(next ?? {}, list) !== undefined &&
    valueAt(was, list) !== undefined;
  if (hides) {
    const type = entry?.type ?? repo.type;
    const typed = type !== undefined && valueAt(before.types?.[type] ?? {}, list) !== undefined;
    return { reason: 'hides-inherited', from: typed ? `types.${type}` : 'defaults' };
  }
  const elsewhere = sameElsewhere(rest(was), rest(is), steps);
  if (elsewhere && holds(was, is, steps, edit)) return undefined;
  return overridden(
    elsewhere
      ? { reason: 'not-applied' }
      : { reason: 'changes-other', where: `repos.${repository}` },
  );
}
