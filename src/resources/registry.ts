/**
 * The ordered list of resource families, checked once when it is built so that
 * a key with two owners or an impossible order cannot reach a run.
 */

import { UNREADABLE } from '../config/sentinels.js';
import type {
  Change,
  KeyClaim,
  Observation,
  PlannedChange,
  RegisteredAdapter,
  RegistryEntries,
  RegistryEntry,
  ResourceAdapter,
  ResourceRegistry,
  ResourceScope,
  ResourceSegment,
} from '../types/index.js';

/**
 * Seal an adapter's own types inside it, so that adapters of different types
 * can sit in one list.
 *
 * This is the only place those types are asserted rather than checked: the
 * observed parts, which come back out of the public observation types, and the
 * payload of a change, which `Change` holds as `unknown`.
 */
export function registered<S extends ResourceScope, Declared, Observed extends object, Payload>(
  adapter: ResourceAdapter<S, Declared, Observed, Payload>,
): RegisteredAdapter<S> {
  const sealed = (changes: readonly Change[]): ReadonlyArray<PlannedChange<Payload>> =>
    changes as ReadonlyArray<PlannedChange<Payload>>;
  return {
    id: adapter.id,
    scope: adapter.scope,
    keys: adapter.keys,
    after: adapter.after,
    requires: adapter.requires,
    prepare(policy) {
      const declared = adapter.declared(policy);
      if (declared === undefined) return undefined;
      return {
        async observe(context) {
          const observed = await adapter.observe.read(context, declared);
          if (observed === undefined) return undefined;
          return Object.fromEntries(
            adapter.observe.parts.flatMap((part) => {
              const value = observed[part];
              return value === UNREADABLE || value === undefined ? [] : [[part, value]];
            }),
          );
        },
        plan(held, owner, target, options) {
          const members = held as Record<string, unknown>;
          const observed = Object.fromEntries(
            adapter.observe.parts.map((part) => [part, members[part] ?? UNREADABLE]),
          ) as Observation<Observed>;
          return adapter.plan({ declared, observed, owner, target, options });
        },
      };
    },
    apply: (context, changes) => adapter.apply(context, sealed(changes)),
    ...(adapter.sequence
      ? { sequence: (changes) => adapter.sequence?.(sealed(changes)) ?? [...changes] }
      : {}),
    ...(adapter.applyAcrossRepositories
      ? {
          applyAcrossRepositories: async (context, changes) =>
            (await adapter.applyAcrossRepositories?.(context, sealed(changes))) ?? [],
        }
      : {}),
  };
}

/** Whether an entry is an adapter rather than a segment. */
export function isAdapter<Entry extends object>(
  entry: Entry,
): entry is Exclude<Entry, ResourceSegment> {
  return 'id' in entry;
}

/** Whether a key is one of the claimed ones. */
export function claims(keys: readonly KeyClaim[], key: string): boolean {
  return keys.some((claim) => (claim.endsWith('.') ? key.startsWith(claim) : key === claim));
}

/** Whether two claims can both own one key. */
export function overlaps(first: KeyClaim, second: KeyClaim): boolean {
  return claims([first], second) || claims([second], first);
}

/**
 * Check the entries of every scope and settle their order: list order, moved
 * only as far as `after` requires.
 *
 * @param entries - Adapters and segments of each scope, in the intended order.
 * @throws Error on a duplicate id or segment, a key with two owners, an unknown
 *   name in `after`, or a cycle.
 */
export function createRegistry(entries: RegistryEntries): ResourceRegistry {
  const adapters = [
    ...entries.repository.filter(isAdapter),
    ...entries.organization.filter(isAdapter),
  ];
  const names = new Set<string>();
  for (const [scope, listed] of Object.entries(entries)) {
    for (const entry of listed) {
      const name = isAdapter(entry) ? entry.id : `${scope} segment ${entry.segment}`;
      if (names.has(name)) throw new Error(`the registry lists "${name}" twice`);
      names.add(name);
    }
  }

  for (const [index, adapter] of adapters.entries()) {
    for (const other of adapters.slice(index + 1)) {
      const shared = adapter.keys.find((claim) => other.keys.some((held) => overlaps(claim, held)));
      if (shared !== undefined) {
        throw new Error(`"${adapter.id}" and "${other.id}" both own the key "${shared}"`);
      }
    }
  }

  return {
    scopes: {
      repository: ordered(entries.repository),
      organization: ordered(entries.organization),
    },
    requires: adapters.flatMap((adapter) => adapter.requires),
  };
}

function ordered<S extends ResourceScope>(
  entries: ReadonlyArray<RegistryEntry<S>>,
): Array<RegistryEntry<S>> {
  const listed = new Set(entries.filter(isAdapter).map((adapter) => adapter.id));
  for (const adapter of entries.filter(isAdapter)) {
    const unknown = adapter.after.find((id) => !listed.has(id));
    if (unknown !== undefined) {
      throw new Error(
        `"${adapter.id}" comes after "${unknown}", which is not registered in its scope`,
      );
    }
  }

  const pending = [...entries];
  const placed = new Set<string>();
  const result: Array<RegistryEntry<S>> = [];
  while (pending.length > 0) {
    const index = pending.findIndex(
      (entry) => !isAdapter(entry) || entry.after.every((id) => placed.has(id)),
    );
    const [next] = index === -1 ? [] : pending.splice(index, 1);
    if (next === undefined) {
      const waiting = pending.filter(isAdapter).map((adapter) => `"${adapter.id}"`);
      throw new Error(`the families ${waiting.join(', ')} wait for each other`);
    }
    if (isAdapter(next)) placed.add(next.id);
    result.push(next);
  }
  return result;
}
