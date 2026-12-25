/** Which changes close the difference between the declared and the stored environments. */

import { UNREADABLE } from '../../config/sentinels.js';
import { nameKey, sameName } from '../../core/names.js';
import { allOf, blockedBy, warnedBy } from '../diagnostics.js';
import { drafted } from '../drafts.js';
import { planSecrets } from '../secrets.js';
import { planVariables } from '../variables.js';
import type { EnvironmentPayload } from './apply.js';
import type { Draft } from '../drafts.js';
import type {
  Blocked,
  ChangeProposal,
  EnvironmentPolicy,
  EnvironmentProtection,
  EnvironmentReferences,
  ExistingDeploymentPattern,
  ExistingEnvironment,
  OwnerKind,
  NameLookup,
} from '../../types/index.js';

interface Context {
  ownerKind: OwnerKind;
  references: EnvironmentReferences | undefined;
}

/** The environment change of a declaration, as the changes under it need it. */
interface Parent {
  key: string;
  planned: boolean;
  blocked: boolean;
}

/** A planned change of who may deploy to an environment, or of when. */
interface ProtectionChange {
  key: string;
  blocked: boolean;
}

const BLOCKED_PROTECTION = blockedBy(
  'dependency.blocked',
  'waits for the protection of the environment, which is blocked',
);
const UNREADABLE_LISTING = blockedBy('read.incomplete', 'could not read the existing environments');
const UNREADABLE_PROTECTION = blockedBy(
  'read.incomplete',
  'could not read the protection this environment has, which updating it would have to keep',
);
const UNREADABLE_REVIEWERS = blockedBy(
  'read.incomplete',
  'could not read the reviewers this environment has, which updating it would have to keep',
);
const BLOCKED_PARENT = blockedBy(
  'dependency.blocked',
  'waits for the environment, which is blocked',
);

/**
 * Environments are created when missing and corrected in the keys the policy
 * writes. One nobody declared is left alone, and removing one has to be spelled
 * `absent`.
 */
export function planEnvironments(
  declarations: readonly EnvironmentPolicy[],
  existing: ExistingEnvironment[] | undefined,
  context: Context,
): Array<ChangeProposal<EnvironmentPayload>> {
  return drafted<EnvironmentPayload>((draft) => {
    for (const declared of declarations) {
      const current = existing?.find((e) => sameName(e.name, declared.name));
      if (declared.mode === 'absent') {
        planRemoval(declared, existing, current, draft);
        continue;
      }
      const protection: ProtectionChange[] = [];
      const protecting = recording(protection, draft);
      const parent = planEnvironment(declared, existing, current, context, protecting);
      planPatterns(declared, existing, current, parent, protecting);
      planApps(declared, existing, current, context, parent, protecting);
      planEnvironmentVariables(declared, existing, current, parent, contents(draft));
      planEnvironmentSecrets(
        declared,
        existing,
        current,
        parent,
        guardedBy(
          protection,
          protectedBranches(declared, current) ? BRANCH_KEYS : [],
          contents(draft),
        ),
      );
    }
  });
}

function planRemoval(
  declared: EnvironmentPolicy,
  existing: ExistingEnvironment[] | undefined,
  current: ExistingEnvironment | undefined,
  draft: Draft,
): void {
  const key = `environments.${declared.name}`;
  if (existing === undefined) {
    draft(key, UNREADABLE, null, {
      ...UNREADABLE_LISTING,
      operation: 'update',
      risk: 'destructive',
    });
    return;
  }
  if (!current) return;
  draft<EnvironmentPayload>(key, current.name, null, {
    operation: 'delete',
    risk: 'destructive',
    ...warnedBy('removal.contents', 'its secrets and variables are deleted with it'),
    payload: { environment: { ...declared, name: current.name } },
  });
}

/** The change of the environment itself: its reviewers, its timers and what may deploy. */
function planEnvironment(
  declared: EnvironmentPolicy,
  existing: ExistingEnvironment[] | undefined,
  current: ExistingEnvironment | undefined,
  context: Context,
  draft: Draft,
): Parent {
  const key = `environments.${declared.name}`;
  const block = (from: unknown, to: unknown, refused: Blocked): Parent => {
    draft(key, from, to, { ...refused, risk: 'sensitive' });
    return { key, planned: true, blocked: true };
  };
  const settings = declaredSettings(declared);

  if (existing === undefined) {
    return block(UNREADABLE, describeWritten(declared), UNREADABLE_LISTING);
  }

  if (!current) {
    const refused = allOf(reviewerProblems(declared, [], [], context));
    const to = describeDeclared(declared);
    if (refused) return block(null, to, refused);
    const payload = withIds(declared, {}, context.references);
    draft<EnvironmentPayload>(key, null, to, { risk: 'sensitive', payload });
    return { key, planned: true, blocked: false };
  }

  const writesReviewers = Boolean(declared.reviewers ?? declared.team_reviewers);
  if (!writesReviewers && settings.length === 0) return { key, planned: false, blocked: false };
  if (current.reviewers === UNREADABLE) {
    return block(
      UNREADABLE,
      describeWritten(declared),
      current.protection === UNREADABLE ? UNREADABLE_PROTECTION : UNREADABLE_REVIEWERS,
    );
  }

  const users = current.reviewers;
  const teams = current.team_reviewers ?? [];
  const wantedUsers = spelledAsStored(declared.reviewers, users);
  const wantedTeams = spelledAsStored(declared.team_reviewers, teams);
  const reviewersDiffer = !sameNames(users, wantedUsers) || !sameNames(teams, wantedTeams);

  const protection = current.protection;
  const readable = protection !== undefined && protection !== UNREADABLE;
  const differing = readable ? settings.filter((setting) => setting.differs(protection)) : settings;
  const reviewed = wantedUsers.length + wantedTeams.length > 0;
  if (!reviewersDiffer && differing.every((setting) => setting.needsReviewers && !reviewed)) {
    return { key, planned: false, blocked: false };
  }

  const from = [
    ...(reviewersDiffer ? [describeReviewers(users, teams)] : []),
    ...(readable ? differing.map((setting) => setting.stored(protection)) : []),
  ].join('; ');
  const to = [
    ...(reviewersDiffer ? [describeReviewers(wantedUsers, wantedTeams)] : []),
    ...differing.map((setting) => setting.wanted),
  ].join('; ');
  if (!readable) return block(from || UNREADABLE, to, UNREADABLE_PROTECTION);

  const reasons = reviewerProblems(declared, users, teams, context);
  if (wantedUsers.length + wantedTeams.length > 6) {
    reasons.push(
      blockedBy(
        'unsupported.value',
        'more than six reviewers with the ones it keeps; write both reviewers and team_reviewers',
      ),
    );
  }
  const refused = allOf(reasons);
  if (refused) return block(from, to, refused);

  const emptied =
    (users.length > 0 && wantedUsers.length === 0) ||
    (teams.length > 0 && wantedTeams.length === 0);
  /** Both protected branches and patterns narrow what may deploy. */
  const opened = declared.deploy_from === 'any' && protection.deployment_branch_policy !== null;
  const environment: EnvironmentPolicy = {
    ...declared,
    name: current.name,
    ...(declared.reviewers || users.length > 0 ? { reviewers: wantedUsers } : {}),
    ...(declared.team_reviewers || teams.length > 0 ? { team_reviewers: wantedTeams } : {}),
  };
  draft<EnvironmentPayload>(key, from, to, {
    risk: emptied || opened ? 'destructive' : 'sensitive',
    payload: {
      ...withIds(environment, current.reviewer_ids ?? {}, context.references),
      keep: protection,
    },
  });
  return { key, planned: true, blocked: false };
}

/** One setting the policy writes besides the reviewers. */
interface Setting {
  wanted: string;
  /** GitHub stores it only on an environment that has reviewers. */
  needsReviewers?: boolean;
  differs: (held: EnvironmentProtection) => boolean;
  stored: (held: EnvironmentProtection) => string;
}

function declaredSettings(declared: EnvironmentPolicy): Setting[] {
  const settings: Setting[] = [];
  const { prevent_self_review: selfReview, wait_minutes: wait, deploy_from: source } = declared;
  if (typeof selfReview === 'boolean') {
    settings.push({
      wanted: `prevent_self_review: ${selfReview}`,
      needsReviewers: selfReview,
      differs: (held) => held.prevent_self_review !== selfReview,
      stored: (held) => `prevent_self_review: ${held.prevent_self_review}`,
    });
  }
  if (typeof wait === 'number') {
    settings.push({
      wanted: `wait_minutes: ${wait}`,
      differs: (held) => held.wait_timer !== wait,
      stored: (held) => `wait_minutes: ${held.wait_timer}`,
    });
  }
  if (source !== undefined && source !== null) {
    const wanted = typeof source === 'string' ? source : 'patterns';
    settings.push({
      wanted: `deploy_from: ${wanted}`,
      differs: (held) => storedSource(held) !== wanted,
      stored: (held) => `deploy_from: ${storedSource(held)}`,
    });
  }
  return settings;
}

function storedSource({ deployment_branch_policy: policy }: EnvironmentProtection): string {
  if (policy === null) return 'any';
  return policy.custom_branch_policies ? 'patterns' : 'protected_branches';
}

/** The declared names, spelled as stored where they are, or the stored ones when unwritten. */
function spelledAsStored(declared: string[] | undefined, stored: string[]): string[] {
  if (!declared) return stored;
  return declared.map((name) => stored.find((held) => sameName(held, name)) ?? name);
}

/** Why the declared reviewers an environment does not hold yet cannot be written. */
function reviewerProblems(
  declared: EnvironmentPolicy,
  users: readonly string[],
  teams: readonly string[],
  { ownerKind, references }: Context,
): Blocked[] {
  const missing = (
    names: readonly string[] | undefined,
    stored: readonly string[],
    found: Record<string, NameLookup> | undefined,
  ): Blocked[] =>
    (names ?? []).flatMap((name) => {
      if (stored.some((held) => sameName(held, name))) return [];
      const resolution = found?.[nameKey(name)];
      return resolution && 'problem' in resolution ? [unresolved(resolution)] : [];
    });

  if (ownerKind === 'user' && declared.team_reviewers?.length) {
    return [blockedBy('unsupported.owner-kind', 'team reviewers need an organization')];
  }
  return [
    ...missing(declared.reviewers, users, references?.users),
    ...missing(declared.team_reviewers, teams, references?.teams),
  ];
}

/** The refusal of a name whose lookup came back with a problem. */
function unresolved({ problem, code }: Extract<NameLookup, { problem: string }>): Blocked {
  return blockedBy(code ?? 'reference.not-found', problem);
}

/** The payload of an environment change, with the reviewer ids already known. */
function withIds(
  environment: EnvironmentPolicy,
  stored: Readonly<Record<string, number>>,
  references: EnvironmentReferences | undefined,
): EnvironmentPayload {
  const ids: Record<string, number> = {};
  const collect = (
    kind: 'user' | 'team',
    names: readonly string[] | undefined,
    found: Record<string, NameLookup> | undefined,
  ): void => {
    for (const name of names ?? []) {
      const key = `${kind}:${nameKey(name)}`;
      const resolution = found?.[nameKey(name)];
      const id = stored[key] ?? (resolution && 'id' in resolution ? resolution.id : undefined);
      if (id !== undefined) ids[key] = id;
    }
  };
  collect('user', environment.reviewers, references?.users);
  collect('team', environment.team_reviewers, references?.teams);
  return { environment, ...(Object.keys(ids).length > 0 ? { reviewer_ids: ids } : {}) };
}

/** A draft whose changes cannot be applied before their environment's. */
function under(parent: Parent, held: boolean, draft: Draft): Draft {
  return (key, from, to, extra) => {
    if (parent.blocked && held) {
      const { payload: _, valueFrom: _source, ...rest } = extra ?? {};
      /** A change that is blocked already keeps its own reason. */
      draft(key, from, to, { ...BLOCKED_PARENT, ...rest });
      return;
    }
    draft(key, from, to, {
      ...extra,
      ...(parent.planned && !parent.blocked ? { waitsFor: [parent.key] } : {}),
    });
  };
}

/** A draft that records each change it passes on. */
function recording(protection: ProtectionChange[], draft: Draft): Draft {
  return (key, from, to, extra) => {
    protection.push({ key, blocked: extra?.blocked !== undefined });
    draft(key, from, to, extra);
  };
}

/** What says which branches of a repository are protected. */
const BRANCH_KEYS = ['branch_protection.', 'rulesets.'] as const;

/** Whether only protected branches deploy to it, as far as it can be told. */
function protectedBranches(
  { deploy_from: declared }: EnvironmentPolicy,
  current: ExistingEnvironment | undefined,
): boolean {
  if (declared !== undefined && declared !== null) return declared === 'protected_branches';
  const protection = current?.protection;
  if (protection === undefined) return false;
  return protection === UNREADABLE || storedSource(protection) === 'protected_branches';
}

/**
 * A draft for secrets. One that sets a value waits for every change of the
 * environment's protection, and is blocked when one of them is, so that the
 * value does not reach an environment that lacks it. It waits the same way for
 * the changes under `branches`. A deletion, and a change that is blocked
 * already, pass as they are.
 */
function guardedBy(
  protection: readonly ProtectionChange[],
  branches: readonly string[],
  draft: Draft,
): Draft {
  return (key, from, to, extra) => {
    if (extra?.operation === 'delete' || extra?.blocked !== undefined) {
      draft(key, from, to, extra);
      return;
    }
    if (protection.some((change) => change.blocked)) {
      const { payload: _, valueFrom: _source, waitsFor: _waits, ...rest } = extra ?? {};
      draft(key, from, to, { ...rest, ...BLOCKED_PROTECTION });
      return;
    }
    const waitsFor = [
      ...new Set([...(extra?.waitsFor ?? []), ...protection.map((change) => change.key)]),
    ];
    draft(key, from, to, {
      ...extra,
      ...(waitsFor.length > 0 ? { waitsFor } : {}),
      ...(branches.length > 0 ? { guardedBy: branches } : {}),
    });
  };
}

/**
 * The patterns are complete: each missing one is added and each stored one that
 * is not listed is removed, one request at a time.
 */
function planPatterns(
  declared: EnvironmentPolicy,
  existing: ExistingEnvironment[] | undefined,
  current: ExistingEnvironment | undefined,
  parent: Parent,
  draft: Draft,
): void {
  const source = declared.deploy_from;
  if (typeof source !== 'object' || source === null) return;

  const protection = current?.protection;
  const takesPatterns =
    protection !== undefined &&
    protection !== UNREADABLE &&
    protection.deployment_branch_policy?.custom_branch_policies === true;
  const change = under(parent, !takesPatterns, draft);
  const wanted: Array<Omit<ExistingDeploymentPattern, 'id'>> = [
    ...(source.branches ?? []).map((name) => ({ type: 'branch' as const, name })),
    ...(source.tags ?? []).map((name) => ({ type: 'tag' as const, name })),
  ];
  const keyOf = ({ type, name }: Omit<ExistingDeploymentPattern, 'id'>): string =>
    `environments.${declared.name}.${type === 'branch' ? 'branches' : 'tags'}.${name}`;

  const held = current ? current.patterns : [];
  if (existing === undefined || held === undefined || held === UNREADABLE) {
    const refused =
      existing === undefined
        ? UNREADABLE_LISTING
        : blockedBy('read.incomplete', 'could not read the existing deployment patterns');
    for (const pattern of wanted) {
      change(keyOf(pattern), UNREADABLE, pattern.name, { ...refused, risk: 'sensitive' });
    }
    return;
  }

  const environment = current?.name ?? declared.name;
  const same = (
    a: Omit<ExistingDeploymentPattern, 'id'>,
    b: Omit<ExistingDeploymentPattern, 'id'>,
  ): boolean => a.type === b.type && a.name === b.name;
  for (const pattern of wanted) {
    if (held.some((stored) => same(stored, pattern))) continue;
    change<EnvironmentPayload>(keyOf(pattern), null, pattern.name, {
      risk: 'sensitive',
      payload: { on: environment, pattern },
    });
  }
  for (const stored of held) {
    if (wanted.some((pattern) => same(stored, pattern))) continue;
    change<EnvironmentPayload>(keyOf(stored), stored.name, null, {
      operation: 'delete',
      risk: 'sensitive',
      payload: { on: environment, pattern: stored, id: stored.id },
    });
  }
}

/** The protection apps are complete, and their slugs compared without case. */
function planApps(
  declared: EnvironmentPolicy,
  existing: ExistingEnvironment[] | undefined,
  current: ExistingEnvironment | undefined,
  { references }: Context,
  parent: Parent,
  draft: Draft,
): void {
  const wanted = declared.protection_apps;
  if (!wanted) return;

  const change = under(parent, !current, draft);
  const keyOf = (slug: string): string => `environments.${declared.name}.protection_apps.${slug}`;
  const held = current ? current.protection_apps : [];
  if (existing === undefined || held === undefined || held === UNREADABLE) {
    const refused =
      existing === undefined
        ? UNREADABLE_LISTING
        : blockedBy('read.incomplete', 'could not read the existing protection apps');
    for (const slug of wanted) {
      change(keyOf(slug), UNREADABLE, slug, { ...refused, risk: 'sensitive' });
    }
    return;
  }

  const environment = current?.name ?? declared.name;
  for (const slug of wanted) {
    if (held.some((app) => sameName(app.slug, slug))) continue;
    let id: number | undefined;
    let blocked: Blocked | undefined;
    if (current) {
      const available = current.available_apps;
      if (available === undefined || available === UNREADABLE) {
        blocked = blockedBy(
          'read.incomplete',
          'could not read the Apps that can guard this environment',
        );
      } else {
        id = available.find((app) => sameName(app.slug, slug))?.id;
        if (id === undefined) {
          blocked = blockedBy(
            'reference.not-found',
            `no App by the slug "${slug}" can guard this environment`,
          );
        }
      }
    } else {
      const resolution = references?.apps[nameKey(slug)];
      if (resolution && 'problem' in resolution) blocked = unresolved(resolution);
      else id = resolution?.id;
    }
    change<EnvironmentPayload>(keyOf(slug), null, slug, {
      risk: 'sensitive',
      ...(blocked ?? {
        payload: { on: environment, app: { slug, ...(id === undefined ? {} : { id }) } },
      }),
    });
  }
  for (const app of held) {
    if (wanted.some((slug) => sameName(slug, app.slug))) continue;
    change<EnvironmentPayload>(keyOf(app.slug), app.slug, null, {
      operation: 'delete',
      risk: 'sensitive',
      payload: { on: environment, rule: app.id },
    });
  }
}

/** A draft of what an environment holds: its variables and secrets. */
function contents(draft: Draft): Draft {
  return (key, from, to, extra) => draft(key, from, to, { ...extra, protectsNothing: true });
}

function planEnvironmentVariables(
  declared: EnvironmentPolicy,
  existing: ExistingEnvironment[] | undefined,
  current: ExistingEnvironment | undefined,
  parent: Parent,
  draft: Draft,
): void {
  const prefix = `environments.${declared.name}.variables.`;
  const environment = current?.name ?? declared.name;
  planVariables<EnvironmentPayload>(
    declared.variables,
    existing === undefined ? UNREADABLE : current ? current.variables : [],
    prefix,
    (variable) => ({ on: environment, variable }),
    under(parent, !current, draft),
  );
}

function planEnvironmentSecrets(
  declared: EnvironmentPolicy,
  existing: ExistingEnvironment[] | undefined,
  current: ExistingEnvironment | undefined,
  parent: Parent,
  draft: Draft,
): void {
  const environment = current?.name ?? declared.name;
  planSecrets<EnvironmentPayload>(
    declared.secrets,
    existing === undefined ? UNREADABLE : current ? current.secrets : [],
    `environments.${declared.name}.secrets.`,
    (secret) => ({ on: environment, secret }),
    under(parent, !current, draft),
  );
}

/** Everything a declaration asks of an environment that is being created. */
function describeDeclared(declared: EnvironmentPolicy): string {
  return [
    describeReviewers(declared.reviewers ?? [], declared.team_reviewers ?? []),
    ...declaredSettings(declared).map((setting) => setting.wanted),
  ].join('; ');
}

/** What the policy writes for an environment that exists or could not be read. */
function describeWritten(declared: EnvironmentPolicy): string {
  const { reviewers, team_reviewers: teams } = declared;
  const parts = [
    ...(reviewers || teams ? [describeReviewers(reviewers ?? [], teams ?? [])] : []),
    ...declaredSettings(declared).map((setting) => setting.wanted),
  ];
  return parts.length > 0 ? parts.join('; ') : 'present';
}

function describeReviewers(users: readonly string[], teams: readonly string[]): string {
  const parts = [
    ...(users.length > 0 ? [`reviewers: ${users.join(', ')}`] : []),
    ...(teams.length > 0 ? [`team reviewers: ${teams.join(', ')}`] : []),
  ];
  return parts.length > 0 ? parts.join('; ') : 'no required reviewers';
}

/** Whether two lists name the same reviewers, in any order. */
function sameNames(first: readonly string[], second: readonly string[]): boolean {
  const sorted = (names: readonly string[]): string => names.map(nameKey).sort().join('\n');
  return first.length === second.length && sorted(first) === sorted(second);
}
