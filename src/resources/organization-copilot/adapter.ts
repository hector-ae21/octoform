/** The Copilot code review settings of an organization. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { nameKey } from '../../core/names.js';
import { errorStatus } from '../../transports/errors.js';
import { blockedBy, readFailure, warnedBy, warnedIf } from '../diagnostics.js';
import { drafted } from '../drafts.js';
import { blockedForPersonalAccount, manages } from '../organization-family.js';
import { describeError } from '../outcomes.js';
import { unmadeInOrganization } from '../refusals.js';
import type { Draft } from '../drafts.js';
import type {
  ChangeOutcome,
  CopilotRunnerPolicy,
  ExistingCopilotDefaultEffort,
  ExistingCopilotRunner,
  Observation,
  OrganizationCopilotPolicy,
  OrganizationState,
  PlannedChange,
  ResourceAdapter,
  UnattributedOutcome,
  Warned,
} from '../../types/index.js';

/** The routes are held in variables so their typing does not fix the parameters here. */
const SETTINGS_PATH: string = '/orgs/{org}/copilot/code-review/settings';
const RUNNER_PATH: string = '/orgs/{org}/copilot/code-review/runner';

const PREFIX = 'organization.copilot.code_review.';
const EFFORT_KEY = `${PREFIX}default_effort`;
const RUNNER_PREFIX = `${PREFIX}runner.`;

type Observed = Required<Pick<OrganizationState, 'copilotDefaultEffort' | 'copilotRunner'>>;

type RunnerBody = Partial<Omit<ExistingCopilotRunner, 'configured_by'>>;

type Payload =
  | { kind: 'effort'; effort: string; managedBy: string }
  | { kind: 'runner'; stored: RunnerBody; set: RunnerBody };

const HELD_BACK = 'could not read the Copilot code review settings';

/**
 * Why a read failed. GitHub takes only classic tokens here, and only answers
 * those with the scopes they hold.
 */
function organizationFailure(error: unknown): { code: string; reason: string } {
  const { code, reason } = readFailure(error);
  const status = errorStatus(error);
  if (status !== 403 && status !== 404) return { code, reason };
  const { response } = error as { response?: { headers?: Record<string, unknown> } };
  const said =
    typeof response?.headers?.['x-oauth-scopes'] === 'string'
      ? 'Copilot code review is not available to this organization, or the token lacks read:org or manage_billing:copilot'
      : 'GitHub takes no GitHub App or fine-grained token for the Copilot code review settings of an organization, and this token shows no classic scopes';
  return { code, reason: `${reason}; ${said}` };
}

function planEffort(
  wanted: string,
  held: ExistingCopilotDefaultEffort | typeof UNREADABLE,
  draft: Draft,
): void {
  if (held === UNREADABLE) {
    draft(EFFORT_KEY, UNREADABLE, wanted, {
      operation: 'update',
      ...blockedBy('read.incomplete', HELD_BACK),
    });
    return;
  }
  const { configured, editable, managed_by: managedBy } = held.default_review_effort;
  const current = configured ?? 'inherit';
  if (current === wanted) return;
  const offered = held.available_review_efforts;
  const refused = !editable
    ? blockedBy('unsupported.enforced', `the ${managedBy} manages the default review effort`)
    : wanted !== 'inherit' && !offered.includes(wanted)
      ? blockedBy(
          'unsupported.value',
          `GitHub offers this organization these review efforts: ${offered.join(', ')}`,
        )
      : undefined;
  draft<Payload>(EFFORT_KEY, current, wanted, {
    operation: 'update',
    ...(refused ?? { payload: { kind: 'effort', effort: wanted, managedBy } }),
  });
}

/** Labels without order or case. */
const labelSet = (labels: readonly string[]): string => JSON.stringify(labels.map(nameKey).sort());

/** What the write takes away besides the values it declares. */
function replacement(
  configuredBy: ExistingCopilotRunner['configured_by'],
  type: ExistingCopilotRunner['runner_type'],
  stored: RunnerBody,
): Warned | undefined {
  const lost = [
    ...(configuredBy === 'code_review'
      ? []
      : ['the runner is inherited, and this write gives Copilot code review one of its own']),
    ...(type === 'standard' && (stored.runner_labels?.length || stored.runner_group_name)
      ? ['a standard runner takes no labels or group, so the stored ones are dropped']
      : []),
  ];
  return lost.length === 0 ? undefined : warnedBy('copilot.runner-replaced', lost.join('; '));
}

function planRunner(
  wanted: CopilotRunnerPolicy,
  held: ExistingCopilotRunner | typeof UNREADABLE,
  draft: Draft,
): void {
  const declared = (
    [
      ['type', 'runner_type', wanted.type],
      ['labels', 'runner_labels', wanted.labels],
      ['group', 'runner_group_name', wanted.group],
      [
        'allow_repository_customization',
        'allow_repository_customization',
        wanted.allow_repository_customization,
      ],
    ] as const
  ).filter(([, , value]) => isManaged(value));
  const common = { operation: 'update', risk: 'sensitive' } as const;

  if (held === UNREADABLE) {
    for (const [name, , value] of declared) {
      draft(`${RUNNER_PREFIX}${name}`, UNREADABLE, value, {
        ...common,
        ...blockedBy('read.incomplete', HELD_BACK),
      });
    }
    return;
  }

  const { configured_by: configuredBy, ...stored } = held;
  const type = wanted.type ?? stored.runner_type;
  const unfit =
    type === 'standard' && (wanted.labels || wanted.group)
      ? blockedBy(
          'declaration.missing',
          'the runner is standard, so its labels and group need "type: labeled"',
        )
      : undefined;

  const replaced = replacement(configuredBy, type, stored);
  for (const [name, field, value] of declared) {
    const current = stored[field];
    const same =
      field === 'runner_labels'
        ? labelSet(current as string[]) === labelSet(value as string[])
        : current === value;
    if (same) continue;
    draft<Payload>(`${RUNNER_PREFIX}${name}`, current, value, {
      ...common,
      ...(unfit && field !== 'allow_repository_customization'
        ? unfit
        : { payload: { kind: 'runner', stored, set: { [field]: value } }, ...warnedIf(replaced) }),
    });
  }
}

function planned(
  declared: OrganizationCopilotPolicy,
  observed: Observation<Observed>,
): ReturnType<typeof drafted<Payload>> {
  return drafted<Payload>((draft) => {
    const { default_effort: effort, runner } = declared.code_review ?? {};
    if (isManaged(effort)) planEffort(effort, observed.copilotDefaultEffort, draft);
    if (runner) planRunner(runner, observed.copilotRunner, draft);
  });
}

/** The whole runner as it has to be sent: a standard one takes no labels and no group. */
function runnerBody(changes: ReadonlyArray<PlannedChange<Payload>>): Record<string, unknown> {
  const body: RunnerBody = {};
  for (const { payload } of changes) {
    if (payload?.kind === 'runner') Object.assign(body, payload.stored);
  }
  for (const { payload } of changes) {
    if (payload?.kind === 'runner') Object.assign(body, payload.set);
  }
  const { runner_labels: labels, runner_group_name: group, ...rest } = body;
  return rest.runner_type === 'standard'
    ? rest
    : { ...rest, runner_labels: labels?.length ? labels : null, runner_group_name: group };
}

/** Only the keys the policy writes are changed. */
export const organizationCopilot: ResourceAdapter<
  'organization',
  OrganizationCopilotPolicy,
  Observed,
  Payload
> = {
  id: 'organization_copilot',
  scope: 'organization',
  keys: ['organization.copilot.'],
  after: [],
  requires: [],

  declared: ({ copilot }) => (copilot && manages(copilot) ? copilot : undefined),

  observe: {
    parts: ['copilotDefaultEffort', 'copilotRunner'],
    async read({ octokit, owner, failed }, declared) {
      const read = async <Held>(
        path: string,
        claim: string,
        complete: (held: Held) => boolean,
      ): Promise<Held | typeof UNREADABLE> => {
        try {
          const { data } = await octokit.request(`GET ${path}`, { org: owner });
          return complete(data as Held) ? (data as Held) : UNREADABLE;
        } catch (error) {
          failed?.(claim, organizationFailure(error));
          return UNREADABLE;
        }
      };
      const { default_effort: effort, runner } = declared.code_review ?? {};
      const state: Partial<Observation<Observed>> = {};
      if (isManaged(effort)) {
        state.copilotDefaultEffort = await read<ExistingCopilotDefaultEffort>(
          SETTINGS_PATH,
          EFFORT_KEY,
          (held) => Boolean(held.default_review_effort && held.available_review_efforts),
        );
      }
      if (runner && manages(runner)) {
        state.copilotRunner = await read<ExistingCopilotRunner>(
          RUNNER_PATH,
          RUNNER_PREFIX,
          (held) => Boolean(held.runner_type && held.runner_labels),
        );
      }
      return state as Observation<Observed>;
    },
  },

  plan({ declared, observed, owner, options }) {
    if (options.ownerKind !== 'user') return planned(declared, observed);
    return blockedForPersonalAccount(
      planned(declared, { copilotDefaultEffort: UNREADABLE, copilotRunner: UNREADABLE }),
      owner,
      'Copilot',
    );
  },

  async apply({ octokit, owner }, changes) {
    const outcomes: ChangeOutcome[] = [];
    const send = async (
      group: ReadonlyArray<PlannedChange<Payload>>,
      request: () => Promise<unknown>,
      refused: (error: unknown) => UnattributedOutcome,
    ): Promise<void> => {
      if (group.length === 0) return;
      let result: UnattributedOutcome | { outcome: 'applied' } = { outcome: 'applied' };
      try {
        await request();
      } catch (error) {
        result = refused(error);
      }
      outcomes.push(...group.map(({ id }) => ({ id, ...result })));
    };

    for (const change of changes) {
      const { payload } = change;
      if (payload?.kind !== 'effort') continue;
      await send(
        [change],
        () =>
          octokit.request(`PATCH ${SETTINGS_PATH}`, {
            org: owner,
            default_review_effort: payload.effort,
          }),
        (error) =>
          errorStatus(error) === 409
            ? {
                outcome: 'blocked',
                error: `the ${payload.managedBy} manages the default review effort: ${describeError(error)}`,
                blockedCode: 'unsupported.enforced',
              }
            : unmadeInOrganization(error),
      );
    }
    const runner = changes.filter(({ payload }) => payload?.kind === 'runner');
    await send(
      runner,
      () => octokit.request(`PUT ${RUNNER_PATH}`, { org: owner, ...runnerBody(runner) }),
      unmadeInOrganization,
    );
    return outcomes;
  },
};
