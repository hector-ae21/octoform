import type { Octokit } from '@octokit/rest';
import { isExcluded, repoType } from '../config/resolve.js';
import { UNREADABLE } from '../config/sentinels.js';
import { classifyRepo, pathsUsedBy } from '../core/classify.js';
import { leftAlone } from '../core/plan.js';
import { noteLeftAlone } from '../cli-notes.js';
import { MAX_REPOSITORIES_PER_BATCH } from '../resources/properties/batch.js';
import {
  detectOwnerKind,
  listRepos,
  readPropertyValues,
  readRepoFile,
  setPropertyValues,
} from '../github/client.js';
import { printable } from '../report/format.js';
import { refusedToken } from '../transports/resilience.js';
import { TEXT_IO } from '../report/io.js';
import { errorCode } from '../exit-status.js';
import {
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from '../cli-exit-codes.js';
import { abortMessage, confirm } from '../cli-prompt.js';
import { worstStatus } from '../exit-status.js';
import type {
  ClassifiedRepository,
  ClassifyOptions,
  ClassifyOutcome,
  ClassifyOutput,
  ErrorCode,
  Io,
  LeftAloneRepository,
  OwnerRun,
  OwnerScope,
  Problem,
  Proposal,
} from '../types/index.js';

export type { ClassifyOptions, Proposal } from '../types/index.js';

/**
 * Propose a type for every repository that has none recorded.
 *
 * Prints and stops there unless `--apply` is given, for the same reason `plan`
 * and `apply` are separate commands: a rule that matches more than its author
 * expected is much easier to notice in a list than after it has been written
 * to seventeen repositories. With `apply` it still asks before writing, unless
 * `yes` is set.
 *
 * A repository that already has a type is never re-examined. Classification
 * exists to fill in what is missing, not to argue with a decision somebody
 * already made — including one made by hand, against the rules.
 *
 * A proposal for a repository the configuration leaves alone is shown and not
 * recorded, and one note says which and why.
 *
 * Nothing is proposed for a repository when a file its rules need cannot be
 * read, and nothing at all when the recorded types cannot be read.
 *
 * @returns The exit class: `0`, `1` when the question is declined, `2` when proposals cannot be recorded for this
 *   owner, `4` when something could not be read, or `5` when a write failed.
 */
export async function classify(
  octokit: Octokit,
  scope: OwnerScope,
  options: ClassifyOptions = {},
): Promise<number> {
  return (await classifyOwner(octokit, scope, options, TEXT_IO)).status;
}

/** {@link classify}, returning what it did and printing and asking where `io` says. */
export async function classifyOwner(
  octokit: Octokit,
  scope: OwnerScope,
  options: ClassifyOptions,
  io: Io,
): Promise<OwnerRun<ClassifyOutput>> {
  const rules = scope.classify?.rules ?? [];
  if (rules.length === 0) {
    io.say(
      'No classify rules declared. Add classify.rules to the configuration to use this command.',
    );
    return { status: EXIT_SUCCESS, result: { proposals: [] } };
  }

  const property = scope.classify?.property;
  const kind = await detectOwnerKind(octokit, scope.owner);
  const all = await listRepos(octokit, scope.owner, kind);

  const recorded =
    property && kind === 'org'
      ? await readPropertyValues(octokit, scope.owner, property)
      : new Map<string, string>();
  if (recorded === undefined) {
    const message = (quote: (value: string) => string): string =>
      `Could not read the "${quote(property ?? '')}" property values of ` +
      `${quote(scope.owner)}, so which repositories already have a type is unknown. ` +
      `Nothing was proposed or written.`;
    io.say(message(printable));
    return {
      status: EXIT_BLOCKED,
      result: { proposals: [] },
      error: { code: 'github.error', message: message(String) },
    };
  }
  for (const repo of all) repo.type = recorded.get(repo.name);

  const unclassified = all.filter(
    (r) => !isExcluded(scope, r.name) && !repoType(scope, r) && !r.archived,
  );

  if (unclassified.length === 0) {
    io.say('Every repository already has a type. Nothing to propose.');
    return { status: EXIT_SUCCESS, result: { proposals: [] } };
  }

  const paths = pathsUsedBy(rules);
  const proposals: Proposal[] = [];
  const undecided: string[] = [];
  const unread: Array<{ repo: string; reasons: string }> = [];

  for (const repo of unclassified) {
    const files: Record<string, string | null | typeof UNREADABLE> = {};
    const reasons: string[] = [];
    for (const path of paths) {
      try {
        files[path] = await readRepoFile(octokit, scope.owner, repo.name, path);
      } catch (error) {
        files[path] = UNREADABLE;
        reasons.push((error as Error).message);
      }
    }

    const type = classifyRepo(rules, { visibility: repo.visibility, files });
    if (type === UNREADABLE) unread.push({ repo: repo.name, reasons: reasons.join('; ') });
    else if (type) {
      const rule = rules.findIndex(
        (candidate) =>
          classifyRepo([candidate], { visibility: repo.visibility, files }) === candidate.type,
      );
      proposals.push({ repo: repo.name, type, rule: rule + 1 });
    } else undecided.push(repo.name);
  }

  report(proposals, undecided, io.say);
  if (unread.length > 0) {
    io.say(
      `\n${unread.length} could not be read and were not classified: ` +
        unread.map((entry) => printable(`${entry.repo} (${entry.reasons})`)).join(', '),
    );
  }
  const status = unread.length === 0 ? EXIT_SUCCESS : EXIT_BLOCKED;
  const examined: ClassifiedRepository[] = [
    ...proposals.map(({ repo, type, rule }) => ({
      repository: repo,
      current: null,
      proposed: type,
      rule,
    })),
    ...undecided.map((repo) => ({
      repository: repo,
      current: null,
      proposed: null,
      reason: 'matched no rule',
    })),
    ...unread.map(({ repo, reasons }) => ({
      repository: repo,
      current: null,
      proposed: null,
      reason: reasons,
    })),
  ];
  const found = (
    exit: number,
    more: Partial<ClassifyOutput> = {},
    error?: Problem,
  ): OwnerRun<ClassifyOutput> => ({
    status: exit,
    result: { proposals: examined, ...more },
    ...(error === undefined ? {} : { error }),
  });

  if (proposals.length === 0) return found(status);

  if (!options.apply) {
    io.say('\nNothing was changed. Re-run with --apply to record these.');
    return found(status);
  }

  if (kind !== 'org' || !property) {
    const message = `Cannot record these automatically: ${
      kind === 'org'
        ? 'no classify.property is declared'
        : `"${scope.owner}" is a personal account, which has no custom properties`
    }. Copy them into the configuration as repos.<name>.type instead.`;
    io.say(`\n${message}`);
    return found(EXIT_USAGE_ERROR, {}, { code: 'config.not-applicable', message });
  }

  const writable: Proposal[] = [];
  const skipped: LeftAloneRepository[] = [];
  for (const proposal of proposals) {
    const repo = unclassified.find((candidate) => candidate.name === proposal.repo);
    const reason = repo && leftAlone(scope, repo);
    if (reason) skipped.push({ repo: proposal.repo, reason });
    else writable.push(proposal);
  }
  const warning = noteLeftAlone(skipped);
  const noted = (run: OwnerRun<ClassifyOutput>): OwnerRun<ClassifyOutput> =>
    warning ? { ...run, warning } : run;
  if (writable.length === 0) return noted(found(status));

  io.say(
    `\nThese would be recorded in the "${printable(property)}" property of ${printable(scope.owner)}.`,
  );
  if (!options.yes) {
    const answer = await confirm(
      `Record ${writable.length} proposal(s) on ${printable(scope.owner)}?`,
      io.asks,
    );
    if (answer !== 'yes') {
      const message = abortMessage(answer);
      io.say(message);
      return noted(
        found(
          worstStatus(status, EXIT_CHANGES_PENDING),
          { declined: true },
          { code: 'run.declined', message },
        ),
      );
    }
  }

  const refusal = refusedToken(octokit);
  if (refusal) throw refusal;

  const written = await write(octokit, scope.owner, property, writable, io.say);
  return noted(
    found(
      worstStatus(status, written.status),
      { outcomes: written.outcomes },
      written.code === undefined
        ? undefined
        : { code: written.code, message: written.message ?? '' },
    ),
  );
}

async function write(
  octokit: Octokit,
  owner: string,
  property: string,
  proposals: Proposal[],
  say: Io['say'],
): Promise<{ status: number; outcomes: ClassifyOutcome[]; code?: ErrorCode; message?: string }> {
  const byType = new Map<string, string[]>();
  for (const proposal of proposals) {
    const list = byType.get(proposal.type) ?? [];
    list.push(proposal.repo);
    byType.set(proposal.type, list);
  }

  say('');
  let failures = 0;
  let code: ErrorCode | undefined;
  const outcomes: ClassifyOutcome[] = [];
  for (const [type, repos] of byType) {
    /** Thirty repositories per request, which is what the endpoint takes. */
    for (let start = 0; start < repos.length; start += MAX_REPOSITORIES_PER_BATCH) {
      const batch = repos.slice(start, start + MAX_REPOSITORIES_PER_BATCH);
      try {
        await setPropertyValues(octokit, owner, batch, [{ property_name: property, value: type }]);
        say(`  ${printable(type)}: recorded on ${batch.length} repositories`);
        outcomes.push(...batch.map((repository) => ({ repository, outcome: 'applied' as const })));
      } catch (error) {
        failures++;
        code ??= errorCode(error);
        const reason = (error as Error).message;
        say(`  ${printable(type)}: FAILED — ${printable(reason)}`);
        outcomes.push(
          ...batch.map((repository) => ({
            repository,
            outcome: 'failed' as const,
            error: reason,
          })),
        );
      }
    }
  }

  say('');
  const message =
    failures === 0
      ? 'All proposals recorded.'
      : `${failures} type(s) failed — see above. Run 'octoform properties sync' first if the property does not exist yet.`;
  say(message);
  return failures === 0
    ? { status: EXIT_SUCCESS, outcomes }
    : { status: EXIT_FAILED, outcomes, code, message };
}

function report(proposals: Proposal[], undecided: string[], say: Io['say']): void {
  if (proposals.length > 0) {
    const width = Math.max(...proposals.map((p) => printable(p.repo).length), 4);
    say(`${proposals.length} proposal(s):\n`);
    for (const proposal of proposals) {
      say(`  ${printable(proposal.repo).padEnd(width)}  ${printable(proposal.type)}`);
    }
  }

  if (undecided.length > 0) {
    say(
      `\n${undecided.length} matched no rule and are left alone: ` +
        undecided.map((name) => printable(name)).join(', '),
    );
  }
}
