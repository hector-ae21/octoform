/** Sending the security settings of an organization. */

import type { Octokit } from '@octokit/rest';
import { sameName } from '../../core/names.js';
import { scanKept } from '../ai-scan.js';
import { errorMessage, errorStatus } from '../../transports/errors.js';
import { describeError } from '../outcomes.js';
import { unmadeInOrganization } from '../refusals.js';
import {
  AI_SCAN_PATH,
  CONFIGURATION_PATH,
  CONFIGURATIONS_PATH,
  DETACH_PATH,
  IMMUTABLE_PATH,
  IMMUTABLE_REPOSITORIES_PATH,
  PATTERNS_PATH,
} from './endpoints.js';
import { fetchPatterns, listConfigurations } from './read.js';
import type {
  AiScanBody,
  ChangeOutcome,
  OrganizationSecurityPayload,
  PlannedChange,
  ResourceScopes,
  UnattributedOutcome,
} from '../../types/index.js';

type Change = PlannedChange<OrganizationSecurityPayload>;

type Send = (route: string, parameters?: Record<string, unknown>) => Promise<unknown>;

interface Context {
  octokit: Octokit;
  org: string;
  send: Send;
}

/** One request, and the changes it makes. */
interface Request {
  changes: Change[];
  run: () => Promise<unknown>;
  /** Whether what `run` resolved to shows the request was not taken. */
  kept?: (answer: unknown) => boolean;
  unmade?: (error: unknown) => UnattributedOutcome;
}

const payloadOf = <Kind extends OrganizationSecurityPayload['kind']>(
  change: Change,
  kind: Kind,
): Extract<OrganizationSecurityPayload, { kind: Kind }> | undefined =>
  change.payload?.kind === kind
    ? (change.payload as Extract<OrganizationSecurityPayload, { kind: Kind }>)
    : undefined;

const UNCHANGED: UnattributedOutcome = {
  outcome: 'blocked',
  error: 'GitHub accepted the request and left it as it was',
  blockedCode: 'unsupported.plan',
};

/** How many repositories one detach request takes. */
const DETACH_LIMIT = 250;

/** Detaching by chunks, keeping how far it got for the message of a failure. */
function detachment({ send }: Context, change: Change, ids: readonly number[]): Request {
  let detached = 0;
  return {
    changes: [change],
    async run() {
      for (; detached < ids.length; detached += DETACH_LIMIT) {
        await send(`DELETE ${DETACH_PATH}`, {
          selected_repository_ids: ids.slice(detached, detached + DETACH_LIMIT),
        });
      }
    },
    unmade: (error) => {
      const result = unmadeInOrganization(error);
      return detached === 0
        ? result
        : {
            ...result,
            error: `${result.error} (${detached} of ${ids.length} repositories were detached before this)`,
          };
    },
  };
}

/** A configuration this run created is found again by its name. */
async function idOf({ octokit, org }: Context, id: number | undefined, name: string) {
  if (id !== undefined) return id;
  const found = (await listConfigurations(octokit, org)).find(
    (configuration) =>
      configuration.target_type === 'organization' && sameName(configuration.name, name),
  );
  if (!found) throw new Error(`there is no configuration named "${name}"`);
  return found.id;
}

/** GitHub refuses a setting of the unbundled products with a bad request. */
function unmadeConfiguration(error: unknown): UnattributedOutcome {
  return errorStatus(error) === 400 && /unbundled advanced security plan/i.test(errorMessage(error))
    ? {
        outcome: 'blocked',
        error: `GitHub does not let this organization set it: ${describeError(error)}`,
        blockedCode: 'unsupported.plan',
      }
    : unmadeInOrganization(error);
}

function configurationRequests(context: Context, changes: readonly Change[]): Request[] {
  const { send } = context;
  const creations: Request[] = [];
  const updates = new Map<number, { changes: Change[]; body: Record<string, unknown> }>();
  const clearings: Request[] = [];
  const defaults: Request[] = [];
  const attachments: Request[] = [];
  const detachments: Request[] = [];
  const removals: Request[] = [];
  for (const change of changes) {
    const created = payloadOf(change, 'create');
    if (created) {
      creations.push({
        changes: [change],
        run: () => send(`POST ${CONFIGURATIONS_PATH}`, created.body),
        unmade: unmadeConfiguration,
      });
    }
    const updated = payloadOf(change, 'update');
    if (updated) {
      const held = updates.get(updated.id) ?? { changes: [], body: {} };
      held.changes.push(change);
      Object.assign(held.body, updated.body);
      updates.set(updated.id, held);
    }
    const defaulted = payloadOf(change, 'default');
    if (defaulted) {
      (defaulted.for === 'none' ? clearings : defaults).push({
        changes: [change],
        run: async () =>
          send(`PUT ${CONFIGURATION_PATH}/defaults`, {
            configuration_id: await idOf(context, defaulted.id, defaulted.name),
            default_for_new_repos: defaulted.for,
          }),
      });
    }
    const attached = payloadOf(change, 'attach');
    if (attached) {
      if (attached.attach.length > 0) {
        attachments.push({
          changes: [change],
          run: async () =>
            send(`POST ${CONFIGURATION_PATH}/attach`, {
              configuration_id: await idOf(context, attached.id, attached.name),
              scope: 'selected',
              selected_repository_ids: attached.attach,
            }),
        });
      }
      detachments.push(detachment(context, change, attached.detach));
    }
    const removed = payloadOf(change, 'delete');
    if (removed) {
      removals.push({
        changes: [change],
        run: () => send(`DELETE ${CONFIGURATION_PATH}`, { configuration_id: removed.id }),
      });
    }
  }
  const patches = [...updates].map(([id, { changes: held, body }]) => ({
    changes: held,
    run: () => send(`PATCH ${CONFIGURATION_PATH}`, { configuration_id: id, ...body }),
    unmade: unmadeConfiguration,
  }));
  return [
    ...creations,
    ...patches,
    ...clearings,
    ...defaults,
    ...attachments,
    ...detachments,
    ...removals,
  ];
}

/**
 * A switch to selected repositories goes in one request with their list, so
 * that no repository is left out in between.
 */
function immutableRequests({ send }: Context, changes: readonly Change[]): Request[] {
  const switched = changes.find(
    (change) => payloadOf(change, 'immutable')?.enforced === 'selected',
  );
  const listed = changes.find((change) => payloadOf(change, 'immutableRepositories'));
  if (switched && listed) {
    return [
      {
        changes: [switched, listed],
        run: () =>
          send(`PUT ${IMMUTABLE_PATH}`, {
            enforced_repositories: 'selected',
            selected_repository_ids: payloadOf(listed, 'immutableRepositories')?.ids,
          }),
      },
    ];
  }
  return changes.flatMap((change): Request[] => {
    const policy = payloadOf(change, 'immutable');
    if (policy) {
      return [
        {
          changes: [change],
          run: () => send(`PUT ${IMMUTABLE_PATH}`, { enforced_repositories: policy.enforced }),
        },
      ];
    }
    const selected = payloadOf(change, 'immutableRepositories');
    if (!selected) return [];
    return [
      {
        changes: [change],
        run: () =>
          send(`PUT ${IMMUTABLE_REPOSITORIES_PATH}`, { selected_repository_ids: selected.ids }),
      },
    ];
  });
}

/** The AI scans go in one request. */
function aiScanRequests({ send }: Context, changes: readonly Change[]): Request[] {
  const scans = changes.filter((change) => payloadOf(change, 'aiScan'));
  if (scans.length === 0) return [];
  const body: AiScanBody = Object.assign(
    {},
    ...scans.map((change) => payloadOf(change, 'aiScan')?.body),
  );
  return [
    {
      changes: scans,
      run: () => send(`PATCH ${AI_SCAN_PATH}`, { ...body }),
      kept: (answer) => scanKept(body, (answer as { data?: unknown }).data),
    },
  ];
}

/** The version is read just before, so that an edit made meanwhile is refused. */
function patternRequests({ octokit, org, send }: Context, changes: readonly Change[]): Request[] {
  const patterns = changes.flatMap((change) => {
    const payload = payloadOf(change, 'pattern');
    return payload ? [{ change, payload }] : [];
  });
  if (patterns.length === 0) return [];
  return [
    {
      changes: patterns.map(({ change }) => change),
      async run() {
        const held = await fetchPatterns(octokit, org);
        const provider = patterns
          .filter(({ payload }) => !payload.custom)
          .map(({ payload: { token, setting } }) => ({
            token_type: token,
            push_protection_setting: setting,
          }));
        const custom = patterns
          .filter(({ payload }) => payload.custom)
          .map(({ payload: { token, setting } }) => ({
            token_type: token,
            custom_pattern_version: held.custom[token]?.version ?? null,
            push_protection_setting: setting,
          }));
        await send(`PATCH ${PATTERNS_PATH}`, {
          ...(held.version === null ? {} : { pattern_config_version: held.version }),
          ...(provider.length > 0 ? { provider_pattern_settings: provider } : {}),
          ...(custom.length > 0 ? { custom_pattern_settings: custom } : {}),
        });
      },
      unmade: (error) =>
        errorStatus(error) === 409
          ? {
              outcome: 'blocked',
              error: `the pattern settings changed meanwhile, so run again: ${describeError(error)}`,
              blockedCode: 'conflict.state',
            }
          : unmadeInOrganization(error),
    },
  ];
}

/**
 * Creations and updates, then defaults, attachments, detachments and removals.
 * A change made by two requests fails when either does.
 */
export async function applyOrganizationSecurity(
  { octokit, owner }: ResourceScopes['organization']['write'],
  changes: ReadonlyArray<Change>,
): Promise<ChangeOutcome[]> {
  const context: Context = {
    octokit,
    org: owner,
    /** The routes are held in variables so their typing does not fix the parameters here. */
    send: (route, parameters = {}) => octokit.request(route, { org: owner, ...parameters }),
  };
  const outcomes = new Map<string, ChangeOutcome>();
  for (const request of [
    ...aiScanRequests(context, changes),
    ...configurationRequests(context, changes),
    ...immutableRequests(context, changes),
    ...patternRequests(context, changes),
  ]) {
    const pending = request.changes.filter(
      ({ id }) => (outcomes.get(id)?.outcome ?? 'applied') === 'applied',
    );
    if (pending.length === 0) continue;
    let result: UnattributedOutcome | { outcome: 'applied' } = { outcome: 'applied' };
    try {
      const answer = await request.run();
      if (request.kept?.(answer)) result = UNCHANGED;
    } catch (error) {
      result = (request.unmade ?? unmadeInOrganization)(error);
    }
    for (const { id } of pending) outcomes.set(id, { id, ...result });
  }
  return [...outcomes.values()];
}
