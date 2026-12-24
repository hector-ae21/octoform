/**
 * What happens to every resource family alike: reading what a policy declares,
 * turning proposals into changes, and applying them in order.
 */

import {
  blockedByPrerequisite,
  orderByDependency,
  withPrerequisites,
} from '../core/dependencies.js';
import { claims, isAdapter } from './registry.js';
import { describeError, oneOutcomeEach } from './outcomes.js';
import type {
  AppliedChange,
  ApplyRun,
  ApplySegments,
  ApplySubject,
  Change,
  ChangeProposal,
  PlanSegments,
  PlanSubject,
  ReadSegments,
  RegisteredAdapter,
  ResourceRegistry,
  ResourceScope,
  ResourceScopes,
  ResourceSegment,
} from '../types/index.js';

function segmentOf<T>(segments: Readonly<Record<string, T>>, entry: ResourceSegment): T {
  const handler = segments[entry.segment];
  if (handler === undefined) throw new Error(`nothing handles the segment "${entry.segment}"`);
  return handler;
}

/**
 * Read what the policy declares, one entry at a time in registry order.
 *
 * A family the policy is silent about is not asked, and a part that could not
 * be read is absent from the result.
 *
 * @returns The parts read, or nothing when nobody was asked.
 */
export async function observeResources<S extends ResourceScope>(
  registry: ResourceRegistry,
  scope: S,
  policy: ResourceScopes[S]['policy'],
  context: ResourceScopes[S]['read'],
  segments: ReadSegments = {},
): Promise<Record<string, unknown> | undefined> {
  const parts: Record<string, unknown> = {};
  let asked = false;
  for (const entry of registry.scopes[scope]) {
    if (!isAdapter(entry)) {
      const read = await segmentOf(segments, entry)();
      if (read === undefined) continue;
      Object.assign(parts, read);
      asked = true;
      continue;
    }
    const prepared = entry.prepare(policy);
    if (prepared === undefined) continue;
    const read = await prepared.observe(context);
    if (read === undefined) continue;
    Object.assign(parts, read);
    asked = true;
  }
  return asked ? parts : undefined;
}

/**
 * Plan every family in registry order and give each proposal its identity and
 * prerequisites.
 *
 * @throws Error when an adapter proposes a key that is not one of its own.
 */
export function planResources<S extends ResourceScope>(
  registry: ResourceRegistry,
  scope: S,
  subject: PlanSubject<S>,
  segments: PlanSegments = {},
): Change[] {
  const { owner, repo } = subject;
  const proposals = registry.scopes[scope].flatMap(
    (entry): Array<ChangeProposal & { repo?: string }> => {
      if (!isAdapter(entry)) return segmentOf(segments, entry)();
      const prepared = entry.prepare(subject.policy);
      if (prepared === undefined) return [];
      const proposed = prepared.plan(subject.held, owner, subject.target, subject.options);
      const foreign = proposed.find((proposal) => !claims(entry.keys, proposal.key));
      if (foreign !== undefined) {
        throw new Error(`"${entry.id}" planned "${foreign.key}", which is not one of its keys`);
      }
      return proposed.map((proposal) => ({
        ...(repo === undefined ? {} : { repo }),
        ...proposal,
      }));
    },
  );

  const idOf = (repository: string | undefined, key: string): string =>
    repository === undefined ? `${owner}#${key}` : `${owner}/${repository}#${key}`;
  const waits = new Map<string, string[]>();
  const changes = proposals.map((proposal): Change => {
    const { operation, risk, waitsFor, ...change } = proposal;
    const id = idOf(change.repo, change.key);
    if (waitsFor !== undefined) {
      waits.set(
        id,
        waitsFor.map((key) => idOf(change.repo, key)),
      );
    }
    return {
      ...change,
      id,
      owner,
      operation:
        operation ?? (change.from === null || change.from === undefined ? 'create' : 'update'),
      risk: risk ?? 'normal',
      prerequisites: [],
    };
  });

  const planned = new Set(changes.map((change) => change.id));
  return withPrerequisites(changes, registry.requires).map((change) => {
    const own = (waits.get(change.id) ?? []).filter((id) => planned.has(id));
    return own.length === 0
      ? change
      : { ...change, prerequisites: [...new Set([...change.prerequisites, ...own])] };
  });
}

/**
 * Apply the changes of one repository or organization, family by family in
 * registry order.
 *
 * A change is handed over only once what it waits for has an outcome, so an
 * adapter receives its changes in as many calls as that takes, and is never
 * handed one whose prerequisite failed. Every change handed over ends with
 * exactly one outcome, whatever the adapter does.
 *
 * @param registry - The families, in order.
 * @param scope - Which of them take part.
 * @param subject - What the writes are made against and with.
 * @param planned - The changes to apply.
 * @param segments - What happens at each segment of the registry.
 */
export async function applyResources<S extends ResourceScope>(
  registry: ResourceRegistry,
  scope: S,
  subject: ApplySubject<S>,
  planned: readonly Change[],
  segments: ApplySegments = {},
): Promise<AppliedChange[]> {
  const changes = orderByDependency(planned);
  const rules = registry.requires;
  const ids = new Set(changes.map((change) => change.id));
  const settled = new Set<string>();
  const failed = new Set<string>();
  const results: AppliedChange[] = [];
  let address = subject.repo ?? '';

  const record = (result: AppliedChange): void => {
    settled.add(result.id);
    if (result.outcome !== 'applied') failed.add(result.id);
    results.push(result);
  };
  const stopped = (change: Change): boolean => {
    const reason = blockedByPrerequisite(change, failed, rules);
    if (reason === undefined) return false;
    record({ ...change, outcome: 'blocked', error: reason });
    return true;
  };
  const renamed = (name: string): void => {
    address = name;
  };
  const run: ApplyRun = {
    changes,
    get repo() {
      return address;
    },
    renamed,
    record,
    stopped,
  };

  const send = async (adapter: RegisteredAdapter<S>, batch: Change[]): Promise<void> => {
    let outcomes: AppliedChange[];
    try {
      outcomes = oneOutcomeEach(batch, await adapter.apply(subject.write(run), batch));
    } catch (error) {
      const message = describeError(error);
      outcomes = batch.map((change) => ({ ...change, outcome: 'failed', error: message }));
    }
    for (const outcome of outcomes) record(outcome);
  };

  /**
   * Hand an adapter what is ready, cutting a batch wherever the next change
   * waits for one in it, so that the order of the changes is kept.
   */
  const handle = async (
    adapter: RegisteredAdapter<S>,
    pending: readonly Change[],
    force: boolean,
  ): Promise<Change[]> => {
    const held: Change[] = [];
    let batch: Change[] = [];
    const flush = async (): Promise<void> => {
      if (batch.length > 0) await send(adapter, batch);
      batch = [];
    };
    for (const change of pending) {
      const unsettled = (): string[] =>
        change.prerequisites.filter((id) => ids.has(id) && !settled.has(id));
      if (unsettled().some((id) => batch.some((earlier) => earlier.id === id))) await flush();
      if (!force && unsettled().length > 0) {
        held.push(change);
        continue;
      }
      if (blockedByPrerequisite(change, failed, rules) !== undefined) {
        await flush();
        stopped(change);
        continue;
      }
      batch.push(change);
    }
    await flush();
    return held;
  };

  let waiting: Array<[RegisteredAdapter<S>, Change[]]> = [];
  for (const entry of registry.scopes[scope]) {
    if (!isAdapter(entry)) {
      await segmentOf(segments, entry)(run);
      continue;
    }
    const claimed = changes.filter((change) => claims(entry.keys, change.key));
    const own = entry.sequence?.(claimed) ?? claimed;
    const held = await handle(entry, own, false);
    if (held.length > 0) waiting.push([entry, held]);
  }

  let force = false;
  while (waiting.length > 0) {
    const before = settled.size;
    const next: Array<[RegisteredAdapter<S>, Change[]]> = [];
    for (const [adapter, pending] of waiting) {
      const held = await handle(adapter, pending, force);
      if (held.length > 0) next.push([adapter, held]);
    }
    force = settled.size === before;
    waiting = next;
  }

  return results;
}

/**
 * Split the changes of several repositories into those that can share a request
 * with other repositories and those that stay in their repository's own run.
 *
 * A change is shared only when its family has an owner-wide step, it waits for
 * nothing and nothing in its repository waits for it: lifting any other out of
 * its repository would let it be sent to a repository that is still archived,
 * or let a repository be archived over a change that failed.
 */
export function separateShared(
  registry: ResourceRegistry,
  planned: readonly Change[],
): { shared: Change[]; sequential: Change[] } {
  const sharing = sharingAdapters(registry);
  const byRepository = new Map<string, Change[]>();
  for (const change of planned) {
    const list = byRepository.get(change.repo ?? '') ?? [];
    list.push(change);
    byRepository.set(change.repo ?? '', list);
  }

  const shared: Change[] = [];
  const sequential: Change[] = [];
  for (const group of byRepository.values()) {
    const waitedFor = new Set(group.flatMap((change) => change.prerequisites));
    for (const change of group) {
      const free =
        sharing.some((adapter) => claims(adapter.keys, change.key)) &&
        change.prerequisites.length === 0 &&
        !waitedFor.has(change.id);
      (free ? shared : sequential).push(change);
    }
  }
  return { shared, sequential };
}

/**
 * Send the shared changes through the owner-wide step of their families, with
 * one outcome for each whatever a family does.
 */
export async function applyAcrossRepositories(
  registry: ResourceRegistry,
  context: ResourceScopes['organization']['write'],
  shared: readonly Change[],
): Promise<AppliedChange[]> {
  const results: AppliedChange[] = [];
  for (const adapter of sharingAdapters(registry)) {
    const own = shared.filter((change) => claims(adapter.keys, change.key));
    if (own.length === 0) continue;
    try {
      const reported = (await adapter.applyAcrossRepositories?.(context, own)) ?? [];
      results.push(...oneOutcomeEach(own, reported));
    } catch (error) {
      const message = describeError(error);
      results.push(
        ...own.map((change) => ({ ...change, outcome: 'failed' as const, error: message })),
      );
    }
  }
  return results;
}

function sharingAdapters(registry: ResourceRegistry): Array<RegisteredAdapter<'repository'>> {
  return registry.scopes.repository.filter(
    (entry): entry is RegisteredAdapter<'repository'> =>
      isAdapter(entry) && entry.applyAcrossRepositories !== undefined,
  );
}
