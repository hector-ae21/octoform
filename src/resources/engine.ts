/**
 * What happens to every resource family alike: reading what a policy declares,
 * turning proposals into changes, and applying them in order.
 */

import { DEFAULT_CONCURRENCY, mapWithConcurrency } from '../core/concurrency.js';
import { nameKey } from '../core/names.js';
import {
  blockedByPrerequisite,
  orderByDependency,
  withPrerequisites,
} from '../core/dependencies.js';
import { groupByRepo } from '../report/format.js';
import { claims } from './registry.js';
import { redact } from '../secrets/redaction.js';
import { describeError, oneOutcomeEach } from './outcomes.js';
import { blockedBy, readFailure } from './diagnostics.js';
import type {
  AppliedChange,
  ApplyRun,
  ApplySubject,
  Change,
  ChangeProposal,
  DependencyRule,
  PlannedChange,
  PlanSubject,
  ReadFailure,
  ReadFailures,
  RegisteredAdapter,
  ResourceRegistry,
  ResourceScope,
  ResourceScopes,
} from '../types/index.js';

/**
 * Read what the policy declares, one family at a time in registry order.
 *
 * A family the policy is silent about is not asked, and a part that could not
 * be read is absent from the result, with why in `readFailures` when a request
 * said so.
 *
 * @returns The parts read, or nothing when nobody was asked.
 */
export async function observeResources<S extends ResourceScope>(
  registry: ResourceRegistry,
  scope: S,
  policy: ResourceScopes[S]['policy'],
  context: ResourceScopes[S]['read'],
): Promise<Record<string, unknown> | undefined> {
  const parts: Record<string, unknown> = {};
  const failures: ReadFailures = {};
  /** The first failure of a claim stands. */
  const failed = (claim: string, failure: unknown): void => {
    failures[claim] ??= isReadFailure(failure) ? failure : readFailure(failure);
  };
  let asked = false;
  for (const adapter of registry.scopes[scope]) {
    const read = await adapter.prepare(policy)?.observe({ ...context, earlier: parts, failed });
    if (read === undefined) continue;
    Object.assign(parts, read);
    asked = true;
  }
  if (Object.keys(failures).length > 0) parts.readFailures = failures;
  return asked ? parts : undefined;
}

function isReadFailure(value: unknown): value is ReadFailure {
  const { code, reason } = (value ?? {}) as { code?: unknown; reason?: unknown };
  return typeof reason === 'string' && typeof code === 'string' && code.startsWith('read.');
}

/**
 * The proposal with why the read it needed failed: the text ends with the
 * reason and the code says what kind of failure it was. Only a `read.incomplete`
 * one is completed, and the most specific claim of its key answers.
 */
function explained(proposal: ChangeProposal, failures: ReadFailures): ChangeProposal {
  const [claim] = Object.keys(failures)
    .filter((candidate) => claims([candidate], proposal.key))
    .sort((a, b) => b.length - a.length);
  const failure = claim === undefined ? undefined : failures[claim];
  if (failure === undefined) return proposal;
  const { code, reason } = failure;
  return {
    ...proposal,
    ...(proposal.blockedCode === 'read.incomplete'
      ? { blocked: `${proposal.blocked}: ${reason}`, blockedCode: code }
      : {}),
    ...(proposal.warningCode === 'read.incomplete'
      ? { warning: `${proposal.warning}: ${reason}`, warningCode: code }
      : {}),
  } as ChangeProposal;
}

/** What the reads of one target failed with, its own settings last. */
function failuresOf(...holders: unknown[]): ReadFailures {
  return Object.assign(
    {},
    ...holders.map((holder) => (holder as { readFailures?: ReadFailures }).readFailures),
  ) as ReadFailures;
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
): Change[] {
  const { owner, repo } = subject;
  const failures = failuresOf(subject.held, subject.target);
  const proposals = registry.scopes[scope].flatMap(
    (adapter): Array<ChangeProposal & { repo?: string }> => {
      const prepared = adapter.prepare(subject.policy);
      if (prepared === undefined) return [];
      const proposed = prepared.plan(subject.held, owner, subject.target, subject.options);
      const foreign = proposed.find((proposal) => !claims(adapter.keys, proposal.key));
      if (foreign !== undefined) {
        throw new Error(`"${adapter.id}" planned "${foreign.key}", which is not one of its keys`);
      }
      return proposed.map((proposal): ChangeProposal & { repo?: string } => ({
        ...(repo === undefined ? {} : { repo }),
        ...explained(proposal, failures),
      }));
    },
  );

  const idOf = (repository: string | undefined, key: string): string =>
    repository === undefined ? `${owner}#${key}` : `${owner}/${repository}#${key}`;
  const waits = new Map<string, string[]>();
  const guarded = new Map<string, readonly string[]>();
  const unprotecting = new Set<string>();
  const guarding = new Map<string, readonly string[]>();
  const changes = proposals.map((proposal): Change => {
    const { operation, risk, waitsFor, guardedBy, protectsNothing, ...change } = proposal;
    const id = idOf(change.repo, change.key);
    if (guardedBy !== undefined) guarded.set(id, guardedBy);
    if (protectsNothing) unprotecting.add(id);
    if (waitsFor !== undefined) {
      waits.set(
        id,
        waitsFor.map((key) => idOf(change.repo, key)),
      );
    }
    const identity = {
      id,
      owner,
      operation:
        operation ?? (change.from === null || change.from === undefined ? 'create' : 'update'),
      risk: risk ?? 'normal',
      prerequisites: [],
    };
    if (change.repo !== undefined) return { ...change, ...identity };
    /** A change of the owner itself is written identity first in a plan. */
    const { key, from, to, ...rest } = change;
    return {
      id,
      owner,
      key,
      operation: identity.operation,
      risk: identity.risk,
      prerequisites: identity.prerequisites,
      from,
      to,
      ...rest,
    };
  });

  const planned = new Set(changes.map((change) => change.id));
  const linked = withPrerequisites(changes, registry.requires, unprotecting).map((change) => {
    const own = (waits.get(change.id) ?? []).filter((id) => planned.has(id));
    const claimed = guarded.get(change.id) ?? [];
    const guards = changes
      .filter((other) => other.repo === change.repo && claims(claimed, other.key))
      .map(({ id }) => id);
    if (guards.length > 0) guarding.set(change.id, guards);
    const prerequisites = [...new Set([...change.prerequisites, ...own, ...guards])];
    return prerequisites.length === change.prerequisites.length
      ? change
      : { ...change, prerequisites };
  });
  const held = blockedByGuards(linked, guarding, registry.requires);
  return scope === 'organization' ? blockedByRefusals(held) : held;
}

/**
 * The changes, each blocked when one guarding it is, however long the chain. The
 * reason is the one of the rule between the two, where there is one.
 *
 * @param guarding - By change id, the ids of the changes that guard it.
 */
function blockedByGuards(
  changes: readonly Change[],
  guarding: ReadonlyMap<string, readonly string[]>,
  rules: readonly DependencyRule[],
): Change[] {
  const settled = new Map(changes.map((change) => [change.id, change]));
  for (const change of orderByDependency(changes)) {
    if (change.blocked !== undefined) continue;
    const refused = (guarding.get(change.id) ?? [])
      .flatMap((id) => settled.get(id) ?? [])
      .find(({ blocked }) => blocked !== undefined);
    if (refused === undefined) continue;
    const rule = rules.find(
      ({ dependent, requires }) =>
        claims([dependent], change.key) && claims([requires], refused.key),
    );
    const { payload: _, valueFrom: _source, ...rest } = change as PlannedChange<unknown>;
    settled.set(change.id, {
      ...rest,
      ...blockedBy(
        'dependency.blocked',
        rule?.because ?? `it waits for ${refused.key}, which is blocked`,
      ),
    });
  }
  return changes.map((change) => settled.get(change.id) ?? change);
}

/**
 * The change, blocked when something it waits for is a creation that planning
 * blocked. A change that is blocked already keeps its own reason.
 */
function refusedWith(change: Change, waited: readonly Change[]): Change {
  if (change.blocked !== undefined) return change;
  const refused = waited.find(
    (other) => other.blocked !== undefined && other.operation === 'create',
  );
  if (refused === undefined) return change;
  return {
    ...change,
    ...blockedBy('dependency.blocked', `it waits for ${refused.key}, which is blocked`),
  };
}

/** {@link refusedWith} over the changes of one organization, each after what it waits for. */
function blockedByRefusals(changes: readonly Change[]): Change[] {
  const settled = new Map(changes.map((change) => [change.id, change]));
  for (const change of orderByDependency(changes)) {
    const waited = change.prerequisites.flatMap((id) => settled.get(id) ?? []);
    settled.set(change.id, refusedWith(change, waited));
  }
  return changes.map((change) => settled.get(change.id) ?? change);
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
 */
export async function applyResources<S extends ResourceScope>(
  registry: ResourceRegistry,
  scope: S,
  subject: ApplySubject<S>,
  planned: readonly Change[],
): Promise<AppliedChange[]> {
  const changes = orderByDependency(planned);
  const rules = registry.requires;
  const ids = new Set(changes.map((change) => change.id));
  const settled = new Set<string>();
  const failed = new Set<string>(subject.failed);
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
    record({ ...change, outcome: 'blocked', error: reason, blockedCode: 'dependency.failed' });
    return true;
  };
  const run: ApplyRun = {
    get repo() {
      return address;
    },
    renamed: (name) => {
      address = name;
    },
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
  for (const adapter of registry.scopes[scope]) {
    const claimed = changes.filter((change) => claims(adapter.keys, change.key));
    const own = adapter.sequence?.(claimed) ?? claimed;
    const held = await handle(adapter, own, false);
    if (held.length > 0) waiting.push([adapter, held]);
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
 * no change of a repository and nothing in its repository waits for it: lifting
 * any other out of its repository would let it be sent to a repository that is
 * still archived, or let a repository be archived over a change that failed.
 * The organization is applied before either, so waiting for it is no obstacle.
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
        change.prerequisites.every((id) => id.startsWith(`${change.owner}#`)) &&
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
    (adapter) => adapter.applyAcrossRepositories !== undefined,
  );
}

/**
 * Apply the changes of one organization.
 *
 * @param failed - Ids of changes of the owner that were not applied.
 */
export function applyOrganization(
  registry: ResourceRegistry,
  context: ResourceScopes['organization']['write'],
  changes: readonly Change[],
  failed?: ReadonlySet<string>,
): Promise<AppliedChange[]> {
  return applyResources(
    registry,
    'organization',
    { ...(failed === undefined ? {} : { failed }), write: () => context },
    changes,
  );
}

/**
 * Apply the changes of one repository. Once it is renamed, every later write
 * uses the new name.
 *
 * @param failed - Ids of changes of the owner that were not applied.
 */
export function applyRepository(
  registry: ResourceRegistry,
  { octokit, owner }: ResourceScopes['organization']['write'],
  repo: string,
  changes: readonly Change[],
  failed?: ReadonlySet<string>,
): Promise<AppliedChange[]> {
  return applyResources(
    registry,
    'repository',
    {
      repo,
      ...(failed === undefined ? {} : { failed }),
      write: (run) => ({ octokit, owner, repo: run.repo, renamed: run.renamed }),
    },
    changes,
  );
}

/**
 * Apply every change of one owner: the organization, then what several
 * repositories can share a request for, then each repository. A repository
 * change whose prerequisite in the organization was not applied is blocked.
 *
 * Never rejects on a failed request: every change ends with exactly one
 * outcome.
 *
 * @param options - How many repositories to apply to at once, and the ids of
 *   planned changes that are not attempted, which whatever depends on them
 *   counts as not applied.
 */
export async function applyOwner(
  registry: ResourceRegistry,
  context: ResourceScopes['organization']['write'],
  changes: readonly Change[],
  options: { concurrency?: number; failed?: ReadonlySet<string> } = {},
): Promise<AppliedChange[]> {
  const organization = changes.filter((change) => change.repo === undefined);
  const organizationResults = await attemptStage(organization, () =>
    applyOrganization(registry, context, organization, options.failed),
  );
  const failed = new Set([
    ...(options.failed ?? []),
    ...organizationResults.filter(({ outcome }) => outcome !== 'applied').map(({ id }) => id),
  ]);

  const { shared, sequential } = separateShared(
    registry,
    changes.filter((change) => change.repo !== undefined),
  );
  const stopped: AppliedChange[] = [];
  const ready = shared.filter((change) => {
    const reason = blockedByPrerequisite(change, failed, registry.requires);
    if (reason !== undefined) {
      stopped.push({
        ...change,
        outcome: 'blocked',
        error: reason,
        blockedCode: 'dependency.failed',
      });
    }
    return reason === undefined;
  });
  const sharedResults = await applyAcrossRepositories(registry, context, ready);

  const repositoryResults = await mapWithConcurrency(
    groupByRepo(sequential),
    options.concurrency ?? DEFAULT_CONCURRENCY,
    ([repo, group]) =>
      attemptStage(group, () => applyRepository(registry, context, repo, group, failed)),
  );

  return oneOutcomeEach(changes, [
    ...organizationResults,
    ...stopped,
    ...sharedResults,
    ...repositoryResults.flat(),
  ]);
}

async function attemptStage(
  changes: readonly Change[],
  run: () => Promise<AppliedChange[]>,
): Promise<AppliedChange[]> {
  try {
    return await run();
  } catch (error) {
    const message = redact(error instanceof Error ? error.message : String(error));
    return changes.map((change) => ({ ...change, outcome: 'failed', error: message }));
  }
}

/**
 * Make the changes of a repository wait for the changes of its organization
 * that their family requires.
 *
 * A rule whose `requires` starts with `organization.` is such an edge. Where
 * both of its sides end with `.`, a change waits for the organization change of
 * the same name. A change that waits for a creation planning blocked is blocked
 * too.
 *
 * @returns The repository changes, unchanged where nothing is planned to wait
 *   for.
 */
export function linkToOrganization(
  registry: ResourceRegistry,
  organization: readonly Change[],
  repository: readonly Change[],
): Change[] {
  const rules = registry.requires.filter((rule) => rule.requires.startsWith('organization.'));
  const byKey = new Map(organization.map((change) => [nameKey(change.key), change]));
  return repository.map((change) => {
    const waited = rules.flatMap((rule) => {
      const found = byKey.get(nameKey(requiredKey(rule, change.key) ?? ''));
      return found !== undefined && (rule.applies?.(found) ?? true) ? [found] : [];
    });
    if (waited.length === 0) return change;
    const ids = waited.map((other) => other.id);
    return refusedWith(
      { ...change, prerequisites: [...new Set([...change.prerequisites, ...ids])] },
      waited,
    );
  });
}

/** The key a change waits for under a rule, or nothing when the rule is not about it. */
function requiredKey({ dependent, requires }: DependencyRule, key: string): string | undefined {
  if (!claims([dependent], key)) return undefined;
  if (!requires.endsWith('.') || !dependent.endsWith('.')) return requires;
  return `${requires}${key.slice(dependent.length)}`;
}
