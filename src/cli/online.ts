/** The commands that ask GitHub, once a configuration and a client exist. */

import { complain } from '../report/io.js';
import {
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from '../cli-exit-codes.js';
import { applyOwner } from '../commands/apply.js';
import { auditOwner } from '../commands/audit.js';
import { classifyOwner } from '../commands/classify.js';
import { inspectApps, inspectCapabilities, inspectMembers } from '../commands/inspect.js';
import { editOwner, prepareEdit, readValueFile } from '../commands/edit.js';
import { prepareResourceEdit } from '../commands/edit-resources.js';
import { runConvert, runInvite, runRemove, runWithdraw } from '../operations/members.js';
import { runCancel, runRerun } from '../operations/runs.js';
import { runRunnerList, runRunnerRemoval } from '../operations/runners.js';
import { runDeliveries, runRedeliver } from '../operations/webhooks.js';
import {
  runInteractionClear,
  runInteractionLimit,
  runInteractionShow,
} from '../operations/interactions.js';
import { runDisable, runDispatch, runEnable } from '../operations/workflows.js';
import { planOwner, summarizePlan } from '../commands/plan.js';
import { syncProperties } from '../commands/properties.js';
import { buildPlanArtifact, checkPlanTarget, writePlanArtifact } from '../config/plan-artifact.js';
import { loadConfigWithSources } from '../config/resolve.js';
import { parseRepoSelector } from '../config/selectors.js';
import { worstStatus } from '../exit-status.js';
import { authenticatedLogin, detectOwnerKind, discoverOwner } from '../github/client.js';
import { renderAudit } from '../report/audit.js';
import { printable } from '../report/format.js';
import {
  reportInspectedApps,
  reportInspectedCapabilities,
  reportInspectedMembers,
} from '../report/inspect.js';
import { isUserlessTokenRefusal } from '../transports/errors.js';
import { requireScopes } from '../transports/rest.js';
import { classicScopesOf } from './arguments.js';
import { forEachOwner } from './owners.js';
import {
  checkRepository,
  noteOnlyPublicVisible,
  noteOrganizationLeftOut,
  printScopeSummary,
  refuseUnknownType,
  requireOneOwner,
  resolveSelection,
} from './selection.js';
import type {
  CliArguments,
  CommandOutcome,
  OnlineCommand,
  OwnerRun,
  OwnerScope,
  PlanResult,
  PreparedEdit,
  Selection,
} from '../types/index.js';
import type { Octokit } from '@octokit/rest';
import type { Run } from './run.js';

/** What every command that asks GitHub starts from. */
interface Session {
  run: Run;
  args: CliArguments;
  octokit: Octokit;
  selection: Selection;
  sourceDigests: Record<string, string>;
  version: () => string;
  /** Run one owner at a time. */
  each: (command: (scope: OwnerScope) => Promise<CommandOutcome>) => Promise<number>;
  /**
   * Check the token. The token of an app installation passes, as the bot
   * account of the app. A command that only reads also runs with a token whose
   * account cannot be told. A command that writes does not.
   */
  enter: (scopes: string[], access: 'read' | 'write') => Promise<void>;
}

/** Load the configuration, connect, and run the command. */
export async function runOnline(
  run: Run,
  args: CliArguments,
  command: OnlineCommand,
  version: () => string,
): Promise<number> {
  const { config, sourceDigests, singleOwnerForm, warnings } = loadConfigWithSources(args.config);
  run.configurationLoaded(singleOwnerForm, warnings);
  refuseUnknownType(config, args);
  const oneTarget =
    command.name === 'workflow' ||
    command.name === 'run' ||
    command.name === 'runners' ||
    command.name === 'webhooks' ||
    command.name === 'interactions' ||
    command.name === 'members' ||
    command.name === 'edit';
  if (oneTarget) requireOneOwner(config, args);
  const prepared = command.name === 'edit' ? preparedEdit(command, args) : undefined;
  if (args.command === 'plan' && args.out !== undefined) checkPlanTarget(args.out);
  const octokit = run.client();
  const selection = await resolveSelection(octokit, config, args);
  printScopeSummary(run, config, selection, args);
  if (args.command === 'plan' || args.command === 'apply') {
    noteOrganizationLeftOut(run, selection, args);
  }

  const session: Session = {
    run,
    args,
    octokit,
    selection,
    sourceDigests,
    version,
    each: async (command) => await forEachOwner(run, octokit, selection, args, command),
    enter: async (scopes, access) => {
      try {
        run.noteRateLimit(await requireScopes(octokit, scopes));
      } catch (error) {
        if (access === 'write' || !isUserlessTokenRefusal(error)) throw error;
        await noteOnlyPublicVisible(run, octokit, selection);
      }
    },
  };

  switch (command.name) {
    case 'audit':
      return await runAudit(session);
    case 'plan':
      return await runPlan(session);
    case 'apply':
      return await runApply(session);
    case 'classify':
      await session.enter(
        args.apply ? ['repo', 'admin:org'] : ['repo'],
        args.apply ? 'write' : 'read',
      );
      return await session.each(async (scope) =>
        warned(
          run,
          scope.owner,
          await classifyOwner(octokit, scope, { apply: args.apply, yes: args.yes }, run.io),
        ),
      );
    case 'properties':
      await session.enter(['repo', 'admin:org'], 'write');
      return await session.each(async (scope) =>
        warned(run, scope.owner, await syncProperties(octokit, scope, { yes: args.yes }, run.io)),
      );
    case 'members':
      return await runMembers(session, command.action, command.login);
    case 'workflow':
      return await runWorkflow(session, command.action, command.workflow);
    case 'run':
      return await runWorkflowRun(session, command.action, command.run);
    case 'runners':
      return await runRunners(session, command);
    case 'webhooks':
      return await runWebhooks(session, command);
    case 'interactions':
      return await runInteractions(session, command);
    case 'edit':
      return await runEdit(session, prepared as PreparedEdit);
    case 'inspect':
      if (command.listing === 'apps') return await runInspectApps(session);
      return command.listing === 'members'
        ? await runInspectMembers(session)
        : await runInspectCapabilities(session);
  }
}

/** Record the note of an owner's run, and leave it out of its entry. */
function warned<Result>(
  run: Run,
  owner: string,
  { warning, ...outcome }: OwnerRun<Result>,
): Omit<OwnerRun<Result>, 'warning'> {
  run.warn(warning, owner);
  return outcome;
}

/** The request of `edit`, checked before a client is built or anything is asked. */
function preparedEdit(
  command: Extract<OnlineCommand, { name: 'edit' }>,
  args: CliArguments,
): PreparedEdit {
  const repo = args.repo === undefined ? undefined : parseRepoSelector(args.repo).name;
  const narrowed = repo === undefined ? {} : { repo };
  if (command.action === 'resource') {
    const { team, name, description, privacy, parent, user, role } = args;
    const { permission, property, values, ruleset, from } = args;
    return prepareResourceEdit(command.command, {
      ...{ team, name, description, privacy, parent, user, role },
      ...{ permission, property, values, ruleset },
      ...(from === undefined ? {} : { from: readValueFile(from) }),
      ...narrowed,
    });
  }
  const { action, key, from } = command;
  const value = from === undefined ? command.value : readValueFile(from);
  return prepareEdit({ action, key, value, ...narrowed });
}

async function runEdit(
  { run, args, octokit, each, enter }: Session,
  prepared: PreparedEdit,
): Promise<number> {
  const repository = prepared.key.repository;
  await enter(
    repository === undefined ? ['repo', 'admin:org'] : classicScopesOf('edit set'),
    'write',
  );
  const options = {
    yes: args.yes,
    allowDestructive: args.allowDestructive,
    yamlSync: !args.noYamlSync,
  };
  return await each(async (scope) => {
    const { status, result, error, warning } = await editOwner(
      octokit,
      args.config,
      scope.owner,
      prepared,
      options,
      run.io,
    );
    run.warn(warning, scope.owner);
    return { status, result, ...(error === undefined ? {} : { error }) };
  });
}

async function runAudit({ run, octokit, selection, each, enter }: Session): Promise<number> {
  await enter(['repo'], 'read');
  await checkRepository(run, octokit, selection);
  return await each(async (scope) => {
    const audit = await auditOwner(octokit, scope, selection.repoName);
    for (const note of audit.notes) {
      run.io.say(`Note: ${printable(note.message)}\n`);
      run.warn(note, scope.owner);
    }
    if (audit.excluded.length > 0) {
      run.warn(
        {
          code: 'run.repository-excluded',
          message: `Excluded (${audit.excluded.length}): ${audit.excluded.join(', ')}`,
        },
        scope.owner,
      );
    }
    if (audit.skipped.length > 0) {
      run.warn(
        {
          code: 'run.repository-archived',
          message: `Archived and skipped (${audit.skipped.length}): ${audit.skipped.join(', ')}`,
        },
        scope.owner,
      );
    }
    if (!run.machine) renderAudit(scope, audit, run.io.say);
    return {
      status: worstStatus(
        audit.findings.length > 0 ? EXIT_CHANGES_PENDING : EXIT_SUCCESS,
        audit.unchecked ? EXIT_BLOCKED : EXIT_SUCCESS,
      ),
      result: {
        findings: audit.findings.map(({ repo, code, issue }) => ({
          repository: repo,
          code,
          message: issue,
        })),
        unchecked: audit.unchecked,
        scanned: audit.considered.length,
      },
    };
  });
}

async function runPlan(session: Session): Promise<number> {
  const { run, args, octokit, selection, each, enter } = session;
  await enter(['repo'], 'read');
  await checkRepository(run, octokit, selection);
  const planResults = new Map<string, PlanResult>();
  const ownerIds = new Map<string, number>();
  const status = await each(async (scope) => {
    const result = await planOwner(
      octokit,
      scope,
      { repo: selection.repoName, type: args.type, concurrency: args.concurrency },
      { quiet: run.machine, reuseReads: true },
    );
    if (args.out) {
      ownerIds.set(scope.owner, (await discoverOwner(octokit, scope.owner)).id);
      planResults.set(scope.owner, result);
    }
    return {
      status: planExitStatus(result),
      summary: toRecord(summarizePlan(result)),
      result,
    };
  });
  if (args.out && selection.owners.length > 0)
    await savePlan(session, args.out, planResults, ownerIds);
  return status;
}

async function savePlan(
  { run, args, octokit, selection, sourceDigests, version }: Session,
  out: string,
  planResults: Map<string, PlanResult>,
  ownerIds: Map<string, number>,
): Promise<void> {
  const unplanned = selection.owners
    .map((scope) => scope.owner)
    .filter((owner) => !planResults.has(owner));
  if (unplanned.length > 0) {
    const message = `No plan was saved: could not plan ${unplanned.join(', ')}.`;
    complain(message);
    run.warn({ code: 'plan.not-saved', message });
    return;
  }
  const unread = [...planResults].flatMap(([owner, result]) =>
    result.errors.map((error) => `${owner}/${error.repo}`),
  );
  if (unread.length > 0) {
    const message = (names: string[]): string =>
      `The saved plan has no changes for what could not be read: ${names.join(', ')}.`;
    complain(message(unread.map(printable)));
    run.warn({ code: 'plan.incomplete', message: message(unread) });
  }
  const artifact = buildPlanArtifact(
    await authenticatedLogin(octokit),
    args.config,
    sourceDigests,
    selection.owners,
    planResults,
    ownerIds,
    version(),
    args.expiresIn,
  );
  writePlanArtifact(out, artifact);
  const saved = `Saved plan to ${printable(out)} (expires ${artifact.expiresAt}).`;
  run.io.say(run.machine ? saved : `\n${saved}`);
}

async function runApply({ run, args, octokit, selection, each, enter }: Session): Promise<number> {
  await enter(classicScopesOf('apply'), 'write');
  await checkRepository(run, octokit, selection);
  return await each(async (scope) => {
    const applied = await applyOwner(
      octokit,
      scope,
      {
        repo: selection.repoName,
        type: args.type,
        yes: args.yes,
        allowDestructive: args.allowDestructive,
        concurrency: args.concurrency,
      },
      run.io,
    );
    const { status, summary, outcomes, blocked, errors, skipped, declined, refused } = applied;
    return {
      status,
      summary: toRecord(summary),
      result: {
        summary,
        outcomes,
        blocked,
        errors,
        skipped,
        ...(declined === undefined ? {} : { declined: true }),
      },
      ...(refused === undefined
        ? {}
        : { error: { code: 'run.needs-permission' as const, message: refused } }),
      ...(declined === undefined
        ? {}
        : { error: { code: 'run.declined' as const, message: declined } }),
    };
  });
}

async function runMembers(
  { run, args, octokit, each, enter }: Session,
  action: 'invite' | 'remove' | 'convert' | 'withdraw',
  login: string,
): Promise<number> {
  await enter(['admin:org'], 'write');
  /**
   * The account this run is authenticated as, read once so the guards can
   * refuse a command that would take away the ability to undo it.
   */
  const actor = await authenticatedLogin(octokit);
  const command = {
    invite: runInvite,
    remove: runRemove,
    convert: runConvert,
    withdraw: runWithdraw,
  }[action];
  return await each(async (scope) => {
    if ((await detectOwnerKind(octokit, scope.owner)) !== 'org') {
      const message = (owner: string): string =>
        `"${owner}" is a personal account, which has no members.`;
      complain(message(printable(scope.owner)));
      return {
        status: EXIT_USAGE_ERROR,
        error: { code: 'config.not-applicable', message: message(scope.owner) },
      };
    }
    const options = {
      yes: args.yes,
      allowDestructive: args.allowDestructive,
      ...(actor === undefined ? {} : { actor }),
      ...(args.role === undefined ? {} : { role: args.role }),
    };
    return await command(octokit, scope, login, options, run.io);
  });
}

async function runWorkflow(
  { run, args, octokit, selection, each, enter }: Session,
  action: 'dispatch' | 'enable' | 'disable',
  workflow: string,
): Promise<number> {
  await enter(['repo'], 'write');
  const repo = selection.repoName as string;
  const options = {
    yes: args.yes,
    ...(args.ref === undefined ? {} : { ref: args.ref }),
    ...(args.inputs === undefined ? {} : { inputs: Object.fromEntries(args.inputs) }),
  };
  const command = { dispatch: runDispatch, enable: runEnable, disable: runDisable }[action];
  return await each((scope) => command(octokit, scope, repo, workflow, options, run.io));
}

async function runWorkflowRun(
  { run, args, octokit, selection, each, enter }: Session,
  action: 'cancel' | 'rerun',
  id: number,
): Promise<number> {
  await enter(['repo'], 'write');
  const repo = selection.repoName as string;
  const options = { yes: args.yes, failed: args.failed };
  const command = action === 'cancel' ? runCancel : runRerun;
  return await each((scope) => command(octokit, scope, repo, id, options, run.io));
}

async function runRunners(
  { args, run, octokit, selection, each, enter }: Session,
  command: Extract<OnlineCommand, { name: 'runners' }>,
): Promise<number> {
  await enter(['repo'], command.action === 'list' ? 'read' : 'write');
  const where = selection.repoName === undefined ? {} : { repo: selection.repoName };
  if (command.action === 'list') {
    return await each((scope) => runRunnerList(octokit, scope, where, run.io));
  }
  const options = { ...where, yes: args.yes, allowDestructive: args.allowDestructive };
  return await each((scope) => runRunnerRemoval(octokit, scope, command.runner, options, run.io));
}

async function runWebhooks(
  { args, run, octokit, selection, each, enter }: Session,
  command: Extract<OnlineCommand, { name: 'webhooks' }>,
): Promise<number> {
  await enter(['repo'], command.action === 'deliveries' ? 'read' : 'write');
  const where = selection.repoName === undefined ? {} : { repo: selection.repoName };
  const { url } = command;
  if (command.action === 'deliveries') {
    return await each((scope) => runDeliveries(octokit, scope, url, where, run.io));
  }
  const options = { ...where, yes: args.yes };
  return await each((scope) =>
    runRedeliver(octokit, scope, url, command.delivery, options, run.io),
  );
}

async function runInteractions(
  { args, run, octokit, selection, each, enter }: Session,
  command: Extract<OnlineCommand, { name: 'interactions' }>,
): Promise<number> {
  await enter(['repo'], command.action === 'show' ? 'read' : 'write');
  const where = selection.repoName === undefined ? {} : { repo: selection.repoName };
  if (command.action === 'show') {
    return await each((scope) => runInteractionShow(octokit, scope, where, run.io));
  }
  const options = { ...where, yes: args.yes };
  if (command.action !== 'limit') {
    return await each((scope) => runInteractionClear(octokit, scope, options, run.io));
  }
  const { requested } = command;
  return await each((scope) => runInteractionLimit(octokit, scope, requested, options, run.io));
}

/** The refusal of an inspection that only an organization has something to answer. */
async function refusePersonal(
  octokit: Octokit,
  owner: string,
  subject: string,
): Promise<CommandOutcome | undefined> {
  if ((await detectOwnerKind(octokit, owner)) === 'org') return undefined;
  const message = (name: string): string =>
    `"${name}" is a personal account, which has no ${subject} to inspect.`;
  complain(message(printable(owner)));
  return {
    status: EXIT_USAGE_ERROR,
    error: { code: 'config.not-applicable', message: message(owner) },
  };
}

async function runInspectApps({ run, octokit, each, enter }: Session): Promise<number> {
  await enter(['admin:org'], 'read');
  return await each(async (scope) => {
    const refused = await refusePersonal(octokit, scope.owner, 'organization app installations');
    if (refused) return refused;
    const report = await inspectApps(octokit, scope);
    if (!run.machine) reportInspectedApps(report);
    const { owner: _owner, ...result } = report;
    return { status: EXIT_SUCCESS, result };
  });
}

async function runInspectMembers({ run, octokit, each, enter }: Session): Promise<number> {
  await enter(['read:org'], 'read');
  return await each(async (scope) => {
    /**
     * A personal account has no members, no outside collaborators and no
     * invitations. Printing empty listings for it would look like an answer
     * rather than a category error.
     */
    const refused = await refusePersonal(octokit, scope.owner, 'members');
    if (refused) return refused;
    const report = await inspectMembers(octokit, scope);
    if (!run.machine) reportInspectedMembers(report);
    const { owner: _owner, ...result } = report;
    return { status: EXIT_SUCCESS, result };
  });
}

async function runInspectCapabilities({ run, octokit, selection, each }: Session): Promise<number> {
  await noteBudget(run, octokit);
  await checkRepository(run, octokit, selection, { noteArchived: true });
  return await each(async (scope) => {
    const report = await inspectCapabilities(octokit, scope, selection.repoName);
    if (!run.machine) reportInspectedCapabilities(scope.owner, report);
    return { status: EXIT_SUCCESS, result: report };
  });
}

/**
 * The rate-limit warning without the scope check, for the command that reports
 * what a token can do. A token GitHub names no account for passes unwarned.
 */
async function noteBudget(run: Run, octokit: Octokit): Promise<void> {
  try {
    run.noteRateLimit(await requireScopes(octokit, []));
  } catch (error) {
    if (!isUserlessTokenRefusal(error)) throw error;
  }
}

/**
 * `5` (failed) beats `4` (blocked, or a repository that could not be read)
 * beats `1` (changes pending): the worst thing that happened to this owner's
 * plan is what its exit class reports.
 */
function planExitStatus(result: PlanResult): number {
  if (result.errors.length > 0 || result.blocked.length > 0) return EXIT_BLOCKED;
  if (result.changes.length > 0) return EXIT_CHANGES_PENDING;
  return EXIT_SUCCESS;
}

function toRecord(value: object): Record<string, number> {
  return Object.fromEntries(Object.entries(value)) as Record<string, number>;
}
