/**
 * Translation between a declared ruleset and the shape GitHub stores.
 *
 * GitHub keeps a ruleset's rules as a list of tagged objects, and a rule is
 * either present or absent — there is no rule that is switched off. A policy,
 * meanwhile, has to be able to say `block_force_push: false` and mean it, and
 * has to read top to bottom rather than as a list of one-field objects.
 *
 * Both directions are derived from one description of the mapping, so a rule
 * cannot be readable and unwritable, or written under a name nothing reads
 * back. The tests round-trip that description rather than each rule by hand.
 */

import { bindChecks, requiredContexts, storedBindings } from './checks.js';
import {
  bypassFor,
  describeBypass,
  describeDeclaredBypass,
  sameBypass,
  storedWorkflow,
} from './identity.js';
import type {
  CodeScanningRule,
  ExistingRuleset,
  MergeQueueRule,
  PatternRule,
  Resolution,
  RuleSettings,
  RulesetEnforcement,
  RulesetPolicy,
  RulesetPropertyMatch,
  RulesetRepositories,
  RulesetTarget,
  StoredActor,
  StoredCheck,
  WorkflowRequirement,
} from '../../types/index.js';

/** A GitHub rule as it is stored: a type, and parameters for some of them. */
interface RawRule {
  type: string;
  parameters?: Record<string, unknown>;
}

/** A property condition as GitHub stores it. */
interface RawPropertyMatch {
  name?: string;
  property_values?: string[];
  source?: string;
}

/**
 * Which repositories a stored ruleset reaches, or nothing when it says.
 *
 * A repository's own ruleset carries no such condition — it is on the
 * repository it governs — so the absence is meaningful rather than empty, and
 * an empty object here would read as "reaches nothing".
 */
export function readRepositories(
  conditions:
    | {
        repository_name?: { include?: string[]; exclude?: string[]; protected?: boolean };
        repository_property?: { include?: RawPropertyMatch[]; exclude?: RawPropertyMatch[] };
      }
    | undefined,
): RulesetRepositories | undefined {
  const byName = conditions?.repository_name;
  const byProperty = conditions?.repository_property;
  if (!byName && !byProperty) return undefined;

  const matches = (raw: RawPropertyMatch[] | undefined): RulesetPropertyMatch[] =>
    (raw ?? [])
      .filter((entry): entry is RawPropertyMatch & { name: string } => Boolean(entry.name))
      .map((entry) => ({
        name: entry.name,
        values: entry.property_values ?? [],
        ...(entry.source === 'system' ? { source: 'system' as const } : {}),
      }));

  return {
    ...(byName?.include === undefined ? {} : { include: byName.include }),
    ...(byName?.exclude === undefined ? {} : { exclude: byName.exclude }),
    ...(byName?.protected === undefined ? {} : { protected: byName.protected }),
    ...(byProperty?.include === undefined ? {} : { properties: matches(byProperty.include) }),
    ...(byProperty?.exclude === undefined
      ? {}
      : { exclude_properties: matches(byProperty.exclude) }),
  };
}

/**
 * What a rule needs beyond the policy itself: the names already looked up, and
 * the repository a required workflow belongs to when it does not name one.
 */
export interface RuleContext {
  resolution: Resolution;
  /** `owner/name` of the repository being managed. */
  repository: string;
}

const NO_CONTEXT: RuleContext = { resolution: new Map(), repository: '' };

/**
 * Rules that carry nothing but their own presence, by the policy key that
 * turns each one on.
 *
 * These are where the two models disagree most directly: `false` here is not a
 * value GitHub stores, it is the instruction to leave the rule out.
 */
const SWITCH_RULES: Readonly<Record<string, string>> = {
  block_creation: 'creation',
  block_deletion: 'deletion',
  block_force_push: 'non_fast_forward',
  require_linear_history: 'required_linear_history',
  require_signatures: 'required_signatures',
  require_license_compliance_scanning: 'license_compliance_scanning',
};

/** The policy keys of the rules that are only there or not. */
export const SWITCH_KEYS = Object.keys(SWITCH_RULES) as ReadonlyArray<keyof RuleSettings>;

/** One rule that has parameters, and how its policy keys map onto them. */
interface ParameterRule {
  type: string;
  /** Declaring any of these declares the rule. */
  keys: readonly (keyof RuleSettings)[];
  /** The GitHub parameters `read` and `write` account for. */
  parameters: readonly string[];
  /** Put back what `write` cannot derive from a policy. */
  restore?: (
    written: Record<string, unknown>,
    existing: ExistingRuleset,
  ) => Record<string, unknown>;
  write: (settings: RuleSettings, context: RuleContext) => Record<string, unknown>;
  read: (parameters: Record<string, unknown>) => Partial<RuleSettings>;
}

/** A stored required status check. */
interface RawCheck {
  context?: string;
  integration_id?: number | null;
}

function readChecks(parameters: Record<string, unknown>): StoredCheck[] {
  return ((parameters['required_status_checks'] ?? []) as RawCheck[]).flatMap((check) =>
    check.context
      ? [
          {
            context: check.context,
            ...(typeof check.integration_id === 'number' ? { appId: check.integration_id } : {}),
          },
        ]
      : [],
  );
}

const MERGE_QUEUE_PARAMETERS: readonly (keyof MergeQueueRule)[] = [
  'merge_method',
  'grouping_strategy',
  'max_entries_to_build',
  'max_entries_to_merge',
  'min_entries_to_merge',
  'min_entries_to_merge_wait_minutes',
  'check_response_timeout_minutes',
];

/** What GitHub gives a merge queue created without choosing. */
const MERGE_QUEUE_DEFAULTS: Required<MergeQueueRule> = {
  merge_method: 'MERGE',
  grouping_strategy: 'ALLGREEN',
  max_entries_to_build: 5,
  max_entries_to_merge: 5,
  min_entries_to_merge: 1,
  min_entries_to_merge_wait_minutes: 5,
  check_response_timeout_minutes: 60,
};

const COPILOT_PARAMETERS = ['review_draft_pull_requests', 'review_on_push'] as const;

/** The parameters among `names` that are there. */
function only(
  parameters: Record<string, unknown>,
  names: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(Object.entries(parameters).filter(([name]) => names.includes(name)));
}

const pattern = (parameters: Record<string, unknown>): PatternRule => ({
  operator: parameters['operator'] as PatternRule['operator'],
  pattern: String(parameters['pattern'] ?? ''),
  ...(parameters['negate'] === true ? { negate: true } : {}),
  ...(parameters['name'] ? { name: String(parameters['name']) } : {}),
});

const patternParameters = (rule: PatternRule): Record<string, unknown> => ({
  operator: rule.operator,
  pattern: rule.pattern,
  negate: rule.negate ?? false,
  ...(rule.name ? { name: rule.name } : {}),
});

/**
 * A pattern rule, of which GitHub has five that differ only in what text they
 * are matched against.
 */
function patternRule(type: string, key: keyof RuleSettings): ParameterRule {
  return {
    type,
    keys: [key],
    parameters: ['operator', 'pattern', 'negate', 'name'],
    write: (settings) => patternParameters(settings[key] as PatternRule),
    read: (parameters) => ({ [key]: pattern(parameters) }) as Partial<RuleSettings>,
  };
}

/** A rule holding exactly one value under a name of its own. */
function singleValueRule(type: string, key: keyof RuleSettings, parameter: string): ParameterRule {
  return {
    type,
    keys: [key],
    parameters: [parameter],
    write: (settings) => ({ [parameter]: settings[key] }),
    read: (parameters) => ({ [key]: parameters[parameter] }) as Partial<RuleSettings>,
  };
}

const PARAMETER_RULES: readonly ParameterRule[] = [
  {
    type: 'pull_request',
    keys: [
      'require_pull_request',
      'required_approvals',
      'dismiss_stale_reviews',
      'require_code_owner_review',
      'require_last_push_approval',
      'require_thread_resolution',
      'allowed_merge_methods',
    ],
    parameters: [
      'required_approving_review_count',
      'dismiss_stale_reviews_on_push',
      'require_code_owner_review',
      'require_last_push_approval',
      'required_review_thread_resolution',
      'allowed_merge_methods',
    ],
    write: (settings) => ({
      required_approving_review_count: settings.required_approvals ?? 0,
      dismiss_stale_reviews_on_push: settings.dismiss_stale_reviews ?? false,
      require_code_owner_review: settings.require_code_owner_review ?? false,
      require_last_push_approval: settings.require_last_push_approval ?? false,
      required_review_thread_resolution: settings.require_thread_resolution ?? false,
      ...(settings.allowed_merge_methods
        ? { allowed_merge_methods: settings.allowed_merge_methods }
        : {}),
    }),
    read: (parameters) => ({
      require_pull_request: true,
      required_approvals: Number(parameters['required_approving_review_count'] ?? 0),
      dismiss_stale_reviews: parameters['dismiss_stale_reviews_on_push'] === true,
      require_code_owner_review: parameters['require_code_owner_review'] === true,
      require_last_push_approval: parameters['require_last_push_approval'] === true,
      require_thread_resolution: parameters['required_review_thread_resolution'] === true,
      ...(Array.isArray(parameters['allowed_merge_methods'])
        ? {
            allowed_merge_methods: parameters[
              'allowed_merge_methods'
            ] as RuleSettings['allowed_merge_methods'],
          }
        : {}),
    }),
  },
  {
    type: 'required_status_checks',
    keys: ['required_checks', 'strict_required_checks', 'checks_not_enforced_on_create'],
    parameters: [
      'required_status_checks',
      'strict_required_status_checks_policy',
      'do_not_enforce_on_create',
    ],
    restore: (written, existing) => ({
      ...written,
      required_status_checks: bindChecks(
        (written['required_status_checks'] as Array<{ context: string }>).map(
          (check) => check.context,
        ),
        existing.checkBindings ?? [],
      ).map(({ context, appId }) => ({
        context,
        ...(appId === undefined ? {} : { integration_id: appId }),
      })),
    }),
    write: (settings) => ({
      required_status_checks: (settings.required_checks ?? []).map((context) => ({ context })),
      strict_required_status_checks_policy: settings.strict_required_checks ?? false,
      do_not_enforce_on_create: settings.checks_not_enforced_on_create ?? false,
    }),
    read: (parameters) => ({
      required_checks: requiredContexts(
        readChecks(parameters).map((check) => check.context),
        storedBindings(readChecks(parameters)),
      ),
      strict_required_checks: parameters['strict_required_status_checks_policy'] === true,
      checks_not_enforced_on_create: parameters['do_not_enforce_on_create'] === true,
    }),
  },
  {
    type: 'update',
    keys: ['block_update', 'allow_fetch_and_merge'],
    parameters: ['update_allows_fetch_and_merge'],
    write: (settings) => ({
      update_allows_fetch_and_merge: settings.allow_fetch_and_merge ?? false,
    }),
    read: (parameters) => ({
      block_update: true,
      allow_fetch_and_merge: parameters['update_allows_fetch_and_merge'] === true,
    }),
  },
  singleValueRule(
    'required_deployments',
    'required_deployments',
    'required_deployment_environments',
  ),
  singleValueRule('file_path_restriction', 'restricted_file_paths', 'restricted_file_paths'),
  singleValueRule(
    'file_extension_restriction',
    'restricted_file_extensions',
    'restricted_file_extensions',
  ),
  singleValueRule('max_file_size', 'max_file_size', 'max_file_size'),
  singleValueRule('max_file_path_length', 'max_file_path_length', 'max_file_path_length'),
  {
    type: 'merge_queue',
    keys: ['merge_queue'],
    parameters: MERGE_QUEUE_PARAMETERS,
    write: (settings) => ({ ...(settings.merge_queue as MergeQueueRule) }),
    read: (parameters) => ({
      merge_queue: only(parameters, MERGE_QUEUE_PARAMETERS) as MergeQueueRule,
    }),
  },
  {
    type: 'code_scanning',
    keys: ['required_code_scanning'],
    parameters: ['code_scanning_tools'],
    write: (settings) => ({ code_scanning_tools: settings.required_code_scanning }),
    read: (parameters) => ({
      required_code_scanning: (parameters['code_scanning_tools'] ?? []) as CodeScanningRule[],
    }),
  },
  {
    type: 'copilot_code_review',
    keys: ['copilot_code_review'],
    parameters: COPILOT_PARAMETERS,
    write: (settings) => ({ ...settings.copilot_code_review }),
    read: (parameters) => ({
      copilot_code_review: only(
        parameters,
        COPILOT_PARAMETERS,
      ) as RuleSettings['copilot_code_review'],
    }),
  },
  {
    type: 'workflows',
    keys: ['required_workflows', 'workflows_not_enforced_on_create'],
    parameters: ['workflows', 'do_not_enforce_on_create'],
    write: (settings, context) => ({
      workflows: (settings.required_workflows ?? []).map((workflow) =>
        storedWorkflow(workflow, context.resolution, context.repository),
      ),
      do_not_enforce_on_create: settings.workflows_not_enforced_on_create ?? false,
    }),
    read: (parameters) => ({
      required_workflows: (parameters['workflows'] ?? []) as WorkflowRequirement[],
      workflows_not_enforced_on_create: parameters['do_not_enforce_on_create'] === true,
    }),
  },
  patternRule('commit_message_pattern', 'commit_message_pattern'),
  patternRule('commit_author_email_pattern', 'commit_author_email_pattern'),
  patternRule('committer_email_pattern', 'committer_email_pattern'),
  patternRule('branch_name_pattern', 'branch_name_pattern'),
  patternRule('tag_name_pattern', 'tag_name_pattern'),
];

/** Every rule type this module can read back out of GitHub's own shape. */
const MODELLED: ReadonlySet<string> = new Set([
  ...Object.values(SWITCH_RULES),
  ...PARAMETER_RULES.map((rule) => rule.type),
]);

/** Every policy key that describes a rule rather than the ruleset itself. */
export const RULE_KEYS: readonly (keyof RuleSettings)[] = [
  ...(Object.keys(SWITCH_RULES) as (keyof RuleSettings)[]),
  ...PARAMETER_RULES.flatMap((rule) => rule.keys),
];

/** Which of the three targets a policy declared, and the refs it names. */
export function targetOf(policy: RulesetPolicy): {
  target: RulesetTarget;
  include: string[];
} | null {
  const declared = [
    policy.target_branches !== undefined ? ('branch' as const) : undefined,
    policy.target_tags !== undefined ? ('tag' as const) : undefined,
    policy.target_pushes ? ('push' as const) : undefined,
  ].filter((value): value is RulesetTarget => value !== undefined);

  if (declared.length !== 1) return null;
  const target = declared[0] as RulesetTarget;
  const include = target === 'branch' ? (policy.target_branches ?? []) : (policy.target_tags ?? []);
  return { target, include: target === 'push' ? [] : include };
}

/**
 * Read a stored ruleset into the shape a policy is written in, keeping any
 * rule, rule parameter and check binding this module does not model so an
 * update can put it back.
 */
export function readRuleset(raw: {
  id: number;
  name: string;
  target?: string;
  enforcement?: string;
  conditions?: {
    ref_name?: { include?: string[]; exclude?: string[] };
    repository_name?: { include?: string[]; exclude?: string[]; protected?: boolean };
    repository_property?: {
      include?: RawPropertyMatch[];
      exclude?: RawPropertyMatch[];
    };
  };
  bypass_actors?: StoredActor[];
  rules?: RawRule[];
}): ExistingRuleset {
  const rules: RuleSettings = {};
  const unmodelled: unknown[] = [];
  const unmodelledParameters: Record<string, Record<string, unknown>> = {};
  let checkBindings: StoredCheck[] = [];

  for (const rule of raw.rules ?? []) {
    if (!MODELLED.has(rule.type)) {
      unmodelled.push(rule);
      continue;
    }
    const switched = Object.entries(SWITCH_RULES).find(([, type]) => type === rule.type);
    if (switched) {
      Object.assign(rules, { [switched[0]]: true });
      continue;
    }
    const binding = PARAMETER_RULES.find((candidate) => candidate.type === rule.type);
    if (!binding) continue;
    const parameters = rule.parameters ?? {};
    Object.assign(rules, binding.read(parameters));
    const rest = Object.entries(parameters).filter(([name]) => !binding.parameters.includes(name));
    if (rest.length > 0) unmodelledParameters[rule.type] = Object.fromEntries(rest);
    if (rule.type === 'required_status_checks') {
      checkBindings = storedBindings(readChecks(parameters));
    }
  }

  /** An absent switch rule is that rule turned off, not an unknown. */
  for (const key of Object.keys(SWITCH_RULES) as (keyof RuleSettings)[]) {
    if (rules[key] === undefined) Object.assign(rules, { [key]: false });
  }

  const repositories = readRepositories(raw.conditions);

  return {
    id: raw.id,
    name: raw.name,
    target: (raw.target ?? 'branch') as RulesetTarget,
    enforcement: (raw.enforcement ?? 'active') as RulesetEnforcement,
    include: (raw.conditions?.ref_name?.include ?? []).map(fromRefName),
    exclude: (raw.conditions?.ref_name?.exclude ?? []).map(fromRefName),
    ...(repositories === undefined ? {} : { repositories }),
    bypass: (raw.bypass_actors ?? []).map((actor) => ({
      actor_type: actor.actor_type,
      actor_id: actor.actor_id ?? null,
      bypass_mode: actor.bypass_mode ?? 'always',
    })),
    rules,
    unmodelled,
    ...(Object.keys(unmodelledParameters).length === 0 ? {} : { unmodelledParameters }),
    ...(checkBindings.length === 0 ? {} : { checkBindings }),
  };
}

/**
 * The rules to send for a ruleset, declared ones folded over whatever is
 * already there.
 *
 * A rule the policy did not mention keeps whatever it had, because updating a
 * ruleset replaces its whole list and octoform has no business deleting a rule
 * nobody asked it about. A rule the policy switched off is the one removal
 * this produces, and only because the file said so. A rule that is still sent
 * keeps the stored parameters no policy key describes.
 *
 * @param policy - The declared ruleset.
 * @param existing - The stored ruleset, when there is one to preserve.
 * @param context - Names already looked up, for the rules that need numbers.
 */
export function rulesFor(
  policy: RulesetPolicy,
  existing?: ExistingRuleset,
  context: RuleContext = NO_CONTEXT,
): RawRule[] {
  const settings: RuleSettings = { ...existing?.rules };
  for (const key of RULE_KEYS) {
    const declared = (policy as RuleSettings)[key];
    if (declared !== undefined) Object.assign(settings, { [key]: declared });
  }
  /** GitHub takes all of these together, so those not declared keep what is stored. */
  if (policy.merge_queue) {
    settings.merge_queue = {
      ...(existing?.rules.merge_queue ?? MERGE_QUEUE_DEFAULTS),
      ...policy.merge_queue,
    };
  }

  const rules: RawRule[] = [];
  for (const [key, type] of Object.entries(SWITCH_RULES)) {
    if (settings[key as keyof RuleSettings] === true) rules.push({ type });
  }
  for (const binding of PARAMETER_RULES) {
    if (!binding.keys.some((key) => settings[key] !== undefined)) continue;
    /** `block_update: false` and `require_pull_request: false` remove the rule. */
    if (settings[binding.keys[0] as keyof RuleSettings] === false) continue;
    const written = binding.write(settings, context);
    rules.push({
      type: binding.type,
      parameters: {
        ...existing?.unmodelledParameters?.[binding.type],
        ...(existing && binding.restore ? binding.restore(written, existing) : written),
      },
    });
  }

  return [...rules, ...((existing?.unmodelled ?? []) as RawRule[])];
}

/**
 * The request body that creates or replaces a ruleset.
 *
 * An update keeps the stored enforcement when the policy declares none, and the
 * stored exclusions too while the target stays the same.
 */
export function rulesetBody(
  policy: RulesetPolicy,
  existing?: ExistingRuleset,
  context: RuleContext = NO_CONTEXT,
): Record<string, unknown> {
  const target = targetOf(policy);
  const exclude =
    policy.exclude ?? (existing && existing.target === target?.target ? existing.exclude : []);
  return {
    name: policy.name,
    target: target?.target ?? 'branch',
    enforcement: policy.enforcement ?? existing?.enforcement ?? 'active',
    bypass_actors: bypassFor(policy, existing?.bypass, context.resolution),
    conditions:
      target?.target === 'push'
        ? {}
        : {
            ref_name: {
              include: (target?.include ?? []).map((ref) => toRefName(ref, target?.target)),
              exclude: exclude.map((ref) => toRefName(ref, target?.target)),
            },
          },
    rules: rulesFor(policy, existing, context),
  };
}

/**
 * Whether the stored ruleset already says everything the policy declares.
 *
 * Only declared keys are compared. A rule somebody configured by hand, and a
 * rule octoform models but this policy says nothing about, are both left out
 * of the question — otherwise every run would offer to strip them.
 *
 * Each rule key is compared with what writing the policy would leave, read
 * back as the stored ruleset is, so a value spelled out at its default is not
 * a difference.
 */
export function sameRuleset(
  current: ExistingRuleset,
  declared: RulesetPolicy,
  context: RuleContext = NO_CONTEXT,
): boolean {
  const target = targetOf(declared);
  if (target && target.target !== current.target) return false;
  if (target && !sameList(current.include, shortRefs(target.include, current.target))) return false;
  if (
    declared.exclude !== undefined &&
    !sameList(current.exclude, shortRefs(declared.exclude, current.target))
  ) {
    return false;
  }
  if (declared.enforcement !== undefined && declared.enforcement !== current.enforcement) {
    return false;
  }
  if (!sameBypass(current.bypass, declared, context.resolution)) return false;

  const written = readRuleset({
    id: current.id,
    name: current.name,
    rules: rulesFor(declared, current, context),
  }).rules;

  return RULE_KEYS.every((key) => {
    if ((declared as RuleSettings)[key] === undefined) return true;
    /**
     * A required workflow names its repository and GitHub stores its id, so
     * the two forms are compared as the one GitHub keeps rather than as text
     * that could never match.
     */
    if (key === 'required_workflows') {
      return same(
        workflowForms(current.rules.required_workflows, context),
        workflowForms(written.required_workflows, context),
      );
    }
    if (key === 'copilot_code_review') {
      return same(copilotForm(current.rules[key]), copilotForm(written[key]));
    }
    return same(current.rules[key], written[key]);
  });
}

function workflowForms(
  workflows: readonly WorkflowRequirement[] | undefined,
  context: RuleContext,
): Record<string, unknown>[] {
  return (workflows ?? []).map((workflow) =>
    storedWorkflow(workflow, context.resolution, context.repository),
  );
}

/** A copilot review rule with every parameter GitHub may leave out as off. */
function copilotForm(review: RuleSettings['copilot_code_review']): object | undefined {
  return review && { review_draft_pull_requests: false, review_on_push: false, ...review };
}

/** A ruleset in one line, for the report. */
export function describeRuleset(policy: RulesetPolicy, context: RuleContext = NO_CONTEXT): string {
  const target = targetOf(policy);
  const parts = [
    target?.target === 'push'
      ? 'every push'
      : `${target?.target ?? 'branch'}: ${shortRefs(target?.include ?? [], target?.target).join(', ')}`,
  ];
  if (policy.exclude?.length) {
    parts.push(`except ${shortRefs(policy.exclude, target?.target).join(', ')}`);
  }
  if (policy.enforcement && policy.enforcement !== 'active') parts.push(policy.enforcement);
  parts.push(...ruleSummary(policy));
  if (policy.bypass !== undefined) {
    parts.push(describeDeclaredBypass(policy));
  }
  return parts.join('; ');
}

/** The stored ruleset in the same one-line form, so a diff reads as a diff. */
export function describeExistingRuleset(
  current: ExistingRuleset,
  context: RuleContext = NO_CONTEXT,
): string {
  const parts = [
    current.target === 'push' ? 'every push' : `${current.target}: ${current.include.join(', ')}`,
  ];
  if (current.exclude.length) parts.push(`except ${current.exclude.join(', ')}`);
  if (current.enforcement !== 'active') parts.push(current.enforcement);
  parts.push(...ruleSummary(current.rules));
  if (current.bypass.length) parts.push(describeBypass(current.bypass, context.resolution));
  if (current.unmodelled.length) parts.push(`${current.unmodelled.length} unmanaged rule(s)`);
  const kept = Object.values(current.unmodelledParameters ?? {}).flatMap(Object.keys).length;
  if (kept > 0) parts.push(`${kept} unmanaged parameter(s)`);
  return parts.join('; ');
}

/**
 * What the ruleset will say once the policy is written over it, in the same
 * form as {@link describeExistingRuleset}: the body an update sends, read back.
 */
export function describeUpdatedRuleset(
  policy: RulesetPolicy,
  current: ExistingRuleset,
  context: RuleContext = NO_CONTEXT,
): string {
  const body = rulesetBody(policy, current, context) as Parameters<typeof readRuleset>[0];
  return describeExistingRuleset(readRuleset({ ...body, id: current.id }), context);
}

function patternSummary(subject: string, rule: PatternRule | undefined): string[] {
  if (!rule) return [];
  const negated = rule.negate ? 'not ' : '';
  const name = rule.name ? ` (${rule.name})` : '';
  return [`${subject} ${negated}${rule.operator} "${rule.pattern}"${name}`];
}

/** A setting object as `key=value` pairs, in a fixed order. */
function pairs(value: object): string {
  return Object.entries(value)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, held]) => `${key}=${String(held)}`)
    .join(', ');
}

function workflowSummary(workflow: WorkflowRequirement): string {
  const home = workflow.repository ?? workflow.repository_id;
  return [
    workflow.path,
    home === undefined ? '' : ` in ${home}`,
    workflow.ref ? ` at ${workflow.ref}` : '',
    workflow.sha ? ` sha ${workflow.sha}` : '',
  ].join('');
}

function ruleSummary(settings: RuleSettings): string[] {
  const parts: string[] = [];
  if (settings.required_approvals !== undefined) {
    parts.push(`${settings.required_approvals} approval(s)`);
  } else if (settings.require_pull_request) {
    parts.push('pull request required');
  }
  if (settings.dismiss_stale_reviews) parts.push('stale reviews dismissed');
  if (settings.require_code_owner_review) parts.push('code owner review');
  if (settings.require_last_push_approval) parts.push('last push approval');
  if (settings.require_thread_resolution) parts.push('conversations resolved');
  if (settings.allowed_merge_methods) {
    parts.push(`merge methods: ${settings.allowed_merge_methods.join(', ')}`);
  }
  if (settings.required_checks?.length)
    parts.push(`checks: ${settings.required_checks.join(', ')}`);
  if (settings.strict_required_checks) parts.push('up-to-date branches');
  if (settings.checks_not_enforced_on_create) parts.push('checks skipped on creation');
  if (settings.required_deployments?.length) {
    parts.push(`deployments: ${settings.required_deployments.join(', ')}`);
  }
  if (settings.required_workflows?.length) {
    parts.push(`workflows: ${settings.required_workflows.map(workflowSummary).join(', ')}`);
  }
  if (settings.workflows_not_enforced_on_create) parts.push('workflows skipped on creation');
  if (settings.block_force_push) parts.push('no force-push');
  if (settings.block_deletion) parts.push('no deletion');
  if (settings.block_creation) parts.push('no creation');
  if (settings.block_update) parts.push('no update');
  if (settings.allow_fetch_and_merge) parts.push('fetch and merge allowed');
  if (settings.require_linear_history) parts.push('linear history');
  if (settings.require_signatures) parts.push('signed commits');
  if (settings.require_license_compliance_scanning) {
    parts.push('license compliance scanning');
  }
  if (settings.merge_queue) {
    const chosen = pairs(settings.merge_queue);
    parts.push(chosen ? `merge queue: ${chosen}` : 'merge queue');
  }
  if (settings.required_code_scanning?.length) {
    const tools = settings.required_code_scanning.map(
      (rule) => `${rule.tool} (${rule.alerts_threshold}, ${rule.security_alerts_threshold})`,
    );
    parts.push(`code scanning: ${tools.join(', ')}`);
  }
  if (settings.copilot_code_review) {
    const chosen = pairs(settings.copilot_code_review);
    parts.push(chosen ? `copilot review: ${chosen}` : 'copilot review');
  }
  parts.push(
    ...patternSummary('commit message', settings.commit_message_pattern),
    ...patternSummary('author email', settings.commit_author_email_pattern),
    ...patternSummary('committer email', settings.committer_email_pattern),
    ...patternSummary('branch name', settings.branch_name_pattern),
    ...patternSummary('tag name', settings.tag_name_pattern),
  );
  if (settings.restricted_file_paths?.length) {
    parts.push(`restricted paths: ${settings.restricted_file_paths.join(', ')}`);
  }
  if (settings.restricted_file_extensions?.length) {
    parts.push(`restricted extensions: ${settings.restricted_file_extensions.join(', ')}`);
  }
  if (settings.max_file_size !== undefined) {
    parts.push(`max file size: ${settings.max_file_size}`);
  }
  if (settings.max_file_path_length !== undefined) {
    parts.push(`max path length: ${settings.max_file_path_length}`);
  }
  return parts;
}

/**
 * Ruleset conditions are stored as full refs (`refs/heads/main`), except for
 * the `~ALL` / `~DEFAULT_BRANCH` placeholders, which stand on their own. The
 * configuration says `main`, so the two forms are translated at this boundary
 * and nowhere else — `plan` compares ref names, not refs.
 */
export function toRefName(ref: string, target: RulesetTarget = 'branch'): string {
  if (ref.startsWith('~') || ref.startsWith('refs/')) return ref;
  return `refs/${target === 'tag' ? 'tags' : 'heads'}/${ref}`;
}

/**
 * Declared ref names in the form a stored ruleset is read back in: without the
 * prefix of their own target. A ref of the other kind keeps its prefix.
 */
function shortRefs(refs: readonly string[], target: RulesetTarget = 'branch'): string[] {
  const prefix = toRefName('', target);
  return refs.map((ref) => (ref.startsWith(prefix) ? ref.slice(prefix.length) : ref));
}

/**
 * Whether a ruleset's ref patterns cover a branch.
 *
 * Used to notice that a branch is claimed by both a ruleset and classic
 * protection. Patterns are matched as GitHub matches them, with `fnmatch` and
 * `FNM_PATHNAME`: `*`, `?` and `[...]` stay within one path segment and `**`
 * crosses them.
 *
 * @param patterns - Ref names or patterns from a ruleset's include or exclude
 * list.
 * @param branch - The branch classic protection names.
 * @param defaultBranch - What `~DEFAULT_BRANCH` currently resolves to.
 */
export function coversBranch(
  patterns: readonly string[],
  branch: string,
  defaultBranch: string,
): boolean {
  return patterns.some((raw) => {
    const pattern = fromRefName(raw);
    if (pattern === '~ALL') return true;
    if (pattern === '~DEFAULT_BRANCH') return branch === defaultBranch;
    return matchesRefPattern(pattern, branch);
  });
}

/** One `fnmatch` pattern against a whole ref name. An invalid range matches nothing. */
function matchesRefPattern(pattern: string, name: string): boolean {
  const expression = pattern.replace(
    /(?<=^|\/)\*\*+\/|\*\*+|\*|\?|\[([!^]?)(\]?[^\]]*)\]|[.+^${}()|[\]\\]/g,
    (token: string, negation?: string, members?: string) => {
      if (members) {
        const held = members.replace(/[\\[\]^]/g, '\\$&');
        return `(?!/)[${negation ? '^' : ''}${held}]`;
      }
      if (token.startsWith('**')) return token.endsWith('/') ? '(?:.*/)?' : '.*';
      if (token === '*') return '[^/]*';
      if (token === '?') return '[^/]';
      return `\\${token}`;
    },
  );
  try {
    return new RegExp(`^${expression}$`, 'u').test(name);
  } catch {
    return false;
  }
}

function fromRefName(ref: string): string {
  if (ref.startsWith('~')) return ref;
  return ref.replace(/^refs\/(?:heads|tags)\//, '');
}

function sameList(current: readonly string[], wanted: readonly string[]): boolean {
  if (current.length !== wanted.length) return false;
  const a = [...current].sort();
  const b = [...wanted].sort();
  return a.every((value, index) => value === b[index]);
}

function same(current: unknown, wanted: unknown): boolean {
  if (Array.isArray(current) && Array.isArray(wanted)) {
    return sameList(current.map(canonical), wanted.map(canonical));
  }
  if (typeof current === 'object' && typeof wanted === 'object') {
    return canonical(current) === canonical(wanted);
  }
  return current === wanted;
}

/**
 * A value as one comparable string, with object keys in a fixed order.
 *
 * Rules whose value is a list of objects — required workflows, code scanning
 * tools — are the reason this cannot be `String`: that renders every object as
 * `[object Object]`, so two different lists of the same length would compare
 * as identical and the difference would never be planned. Sorting the keys is
 * the other half, since a policy writes them in whatever order reads best and
 * GitHub returns them in its own.
 */
function canonical(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, held]) => held !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([key, held]) => `${key}:${canonical(held)}`).join(',')}}`;
}
