import type { Octokit } from '@octokit/rest';
import { isExcluded, repoType } from '../config/resolve.js';
import { UNREADABLE } from '../config/sentinels.js';
import { classifyRepo, pathsUsedBy } from '../core/classify.js';
import { MAX_REPOSITORIES_PER_BATCH } from '../resources/properties/batch.js';
import {
  detectOwnerKind,
  listRepos,
  readPropertyValues,
  readRepoFile,
  setPropertyValues,
} from '../github/client.js';
import { printable } from '../report/format.js';
import {
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from '../cli-exit-codes.js';
import { abortMessage, confirm } from '../cli-prompt.js';
import { worstStatus } from '../exit-status.js';
import type { ClassifyOptions, OwnerScope, Proposal } from '../types/index.js';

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
  const rules = scope.classify?.rules ?? [];
  if (rules.length === 0) {
    console.log(
      'No classify rules declared. Add classify.rules to the configuration to use this command.',
    );
    return EXIT_SUCCESS;
  }

  const property = scope.classify?.property;
  const kind = await detectOwnerKind(octokit, scope.owner);
  const all = await listRepos(octokit, scope.owner, kind);

  const recorded =
    property && kind === 'org'
      ? await readPropertyValues(octokit, scope.owner, property)
      : new Map<string, string>();
  if (recorded === undefined) {
    console.log(
      `Could not read the "${printable(property ?? '')}" property values of ` +
        `${printable(scope.owner)}, so which repositories already have a type is unknown. ` +
        `Nothing was proposed or written.`,
    );
    return EXIT_BLOCKED;
  }
  for (const repo of all) repo.type = recorded.get(repo.name);

  const unclassified = all.filter(
    (r) => !isExcluded(scope, r.name) && !repoType(scope, r) && !r.archived,
  );

  if (unclassified.length === 0) {
    console.log('Every repository already has a type. Nothing to propose.');
    return EXIT_SUCCESS;
  }

  const paths = pathsUsedBy(rules);
  const proposals: Proposal[] = [];
  const undecided: string[] = [];
  const unread: string[] = [];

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
    if (type === UNREADABLE) unread.push(`${repo.name} (${reasons.join('; ')})`);
    else if (type) proposals.push({ repo: repo.name, type });
    else undecided.push(repo.name);
  }

  report(proposals, undecided);
  if (unread.length > 0) {
    console.log(
      `\n${unread.length} could not be read and were not classified: ` +
        unread.map((entry) => printable(entry)).join(', '),
    );
  }
  const status = unread.length === 0 ? EXIT_SUCCESS : EXIT_BLOCKED;

  if (proposals.length === 0) return status;

  if (!options.apply) {
    console.log('\nNothing was changed. Re-run with --apply to record these.');
    return status;
  }

  if (kind !== 'org' || !property) {
    console.log(
      `\nCannot record these automatically: ${
        kind === 'org'
          ? 'no classify.property is declared'
          : `"${scope.owner}" is a personal account, which has no custom properties`
      }. Copy them into the configuration as repos.<name>.type instead.`,
    );
    return EXIT_USAGE_ERROR;
  }

  console.log(
    `\nThese would be recorded in the "${printable(property)}" property of ${printable(scope.owner)}.`,
  );
  if (!options.yes) {
    const answer = await confirm(
      `Record ${proposals.length} proposal(s) on ${printable(scope.owner)}?`,
    );
    if (answer !== 'yes') {
      console.log(abortMessage(answer));
      return worstStatus(status, EXIT_CHANGES_PENDING);
    }
  }

  return worstStatus(status, await write(octokit, scope.owner, property, proposals));
}

async function write(
  octokit: Octokit,
  owner: string,
  property: string,
  proposals: Proposal[],
): Promise<number> {
  const byType = new Map<string, string[]>();
  for (const proposal of proposals) {
    const list = byType.get(proposal.type) ?? [];
    list.push(proposal.repo);
    byType.set(proposal.type, list);
  }

  console.log('');
  let failures = 0;
  for (const [type, repos] of byType) {
    /** Thirty repositories per request, which is what the endpoint takes. */
    for (let start = 0; start < repos.length; start += MAX_REPOSITORIES_PER_BATCH) {
      const batch = repos.slice(start, start + MAX_REPOSITORIES_PER_BATCH);
      try {
        await setPropertyValues(octokit, owner, batch, [{ property_name: property, value: type }]);
        console.log(`  ${printable(type)}: recorded on ${batch.length} repositories`);
      } catch (error) {
        failures++;
        console.log(`  ${printable(type)}: FAILED — ${printable((error as Error).message)}`);
      }
    }
  }

  console.log('');
  console.log(
    failures === 0
      ? 'All proposals recorded.'
      : `${failures} type(s) failed — see above. Run 'octoform properties sync' first if the property does not exist yet.`,
  );
  return failures === 0 ? EXIT_SUCCESS : EXIT_FAILED;
}

function report(proposals: Proposal[], undecided: string[]): void {
  if (proposals.length > 0) {
    const width = Math.max(...proposals.map((p) => printable(p.repo).length), 4);
    console.log(`${proposals.length} proposal(s):\n`);
    for (const proposal of proposals) {
      console.log(`  ${printable(proposal.repo).padEnd(width)}  ${printable(proposal.type)}`);
    }
  }

  if (undecided.length > 0) {
    console.log(
      `\n${undecided.length} matched no rule and are left alone: ` +
        undecided.map((name) => printable(name)).join(', '),
    );
  }
}
