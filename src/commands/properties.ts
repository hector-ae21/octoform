import type { Octokit } from '@octokit/rest';
import {
  detectOwnerKind,
  listRepos,
  putPropertySchema,
  readPropertyDefinitions,
  readPropertyValues,
  setPropertyValues,
} from '../github/client.js';
import {
  definitionBody,
  describeDefinition,
  sameDefinition,
  typeProblem,
} from '../resources/property-definitions/model.js';
import { MAX_REPOSITORIES_PER_BATCH } from '../resources/properties/batch.js';
import { entryNamed, sameName } from '../core/names.js';
import { leftAlone } from '../core/plan.js';
import { noteLeftAlone } from '../cli-notes.js';
import {
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from '../cli-exit-codes.js';
import { abortMessage, confirm } from '../cli-prompt.js';
import { printable } from '../report/format.js';
import { refusedToken } from '../transports/resilience.js';
import { TEXT_IO, complain } from '../report/io.js';
import { errorCode } from '../exit-status.js';
import type {
  ErrorCode,
  ExistingProperty,
  Io,
  LeftAloneRepository,
  OwnerRun,
  OwnerScope,
  PropertiesOutput,
  PropertiesSyncOptions,
  PropertyDefinition,
  PropertyOutcome,
} from '../types/index.js';

export type { PropertiesSyncOptions } from '../types/index.js';

/**
 * Bring the custom property that stores each repository's type into line with
 * the configuration: define it if it does not exist, and record the types the
 * file declares under `repos.<name>.type`.
 *
 * The set of allowed values is `Object.keys(types)`, not a separate list. A
 * configuration that declares a policy for `npm-package` has already said
 * `npm-package` is a type; asking for it twice only creates somewhere for the
 * two answers to differ.
 *
 * Everything is read and shown first, and nothing is written until the answer
 * is yes, unless `yes` is set. A schema that already matches is not written.
 *
 * A declared repository that does not exist, or that the configuration leaves
 * alone, is not written to, and one note says which and why.
 *
 * Organizations only, and not because of an oversight: custom properties are
 * an organization-level feature and a personal account has no such API. There,
 * `repos.<name>.type` in the configuration file is the only store there is,
 * and it already works without this command.
 *
 * @returns The exit class: `0`, `1` when the question is declined, `2` when
 *   there is nothing this command can sync for the owner, `4` when something could not be read, or `5` when a
 *   write failed.
 */
export async function propertiesSync(
  octokit: Octokit,
  scope: OwnerScope,
  options: PropertiesSyncOptions = {},
): Promise<number> {
  return (await syncProperties(octokit, scope, options, TEXT_IO)).status;
}

/** {@link propertiesSync}, returning what it did and printing and asking where `io` says. */
export async function syncProperties(
  octokit: Octokit,
  scope: OwnerScope,
  options: PropertiesSyncOptions,
  io: Io,
): Promise<OwnerRun<PropertiesOutput>> {
  const property = scope.classify?.property;
  if (!property) {
    return refuse(
      'config.invalid',
      'No classify.property declared in the configuration — nothing to sync.',
    );
  }

  const kind = await detectOwnerKind(octokit, scope.owner);
  if (kind !== 'org') {
    return refuse(
      'config.not-applicable',
      `"${scope.owner}" is a personal account. Custom properties are an organization-only ` +
        `feature, so there is nothing to sync — declare types under repos.<name>.type instead.`,
    );
  }

  const allowedValues = Object.keys(scope.types ?? {});
  if (allowedValues.length === 0) {
    return refuse(
      'config.invalid',
      'No types declared under "types" — the allowed values of the property are taken from ' +
        'there, so there would be nothing to allow.',
    );
  }

  io.say(`Property "${printable(property)}" on ${printable(scope.owner)}`);
  io.say(`  allowed values: ${allowedValues.map(printable).join(', ')}`);

  /**
   * The definition is read before it is written. GitHub does not document what
   * an omitted field becomes, and the description, the default and who may
   * edit the values are not this command's to change.
   */
  const definitions = await readPropertyDefinitions(octokit, scope.owner);
  const refusal = refusedToken(octokit);
  if (refusal) throw refusal;
  if (definitions === undefined) {
    return refuse(
      'github.error',
      '  schema: FAILED — could not read the current property definitions, and writing one ' +
        'replaces every field of it.',
      EXIT_BLOCKED,
    );
  }

  const declaredSchema: PropertyDefinition = {
    value_type: 'single_select',
    allowed_values: allowedValues,
  };
  const held = entryNamed(definitions, property)?.[1];
  const retyped = typeProblem(declaredSchema, held);
  if (retyped !== undefined) {
    return refuse('run.state-conflict', `  schema: FAILED — ${retyped}.`, EXIT_BLOCKED);
  }
  const schema =
    held && sameDefinition(held, declaredSchema) ? undefined : definitionBody(declaredSchema, held);

  const declared = new Map<string, string>();
  for (const [name, entry] of Object.entries(scope.repos ?? {})) {
    if (entry?.type) declared.set(name, entry.type);
  }

  const byType = new Map<string, string[]>();
  const eligible: Array<{ name: string; type: string }> = [];
  const skipped: LeftAloneRepository[] = [];
  if (declared.size > 0) {
    const listed = await listRepos(octokit, scope.owner, kind);
    for (const [name, type] of declared) {
      const found = listed.find((repo) => sameName(repo.name, name));
      const reason = found ? leftAlone(scope, found) : 'missing';
      if (found && !reason) eligible.push({ name: found.name, type });
      else skipped.push({ repo: found?.name ?? name, reason: reason ?? 'missing' });
    }
  }
  const warning = noteLeftAlone(skipped);
  const noted = (run: OwnerRun<PropertiesOutput>): OwnerRun<PropertiesOutput> =>
    warning ? { ...run, warning } : run;

  if (eligible.length > 0) {
    const current = await readPropertyValues(octokit, scope.owner, property);
    if (current === undefined) {
      return noted(
        refuse(
          'github.error',
          '  values: FAILED — could not read the recorded values, so which ones differ is unknown.',
          EXIT_BLOCKED,
        ),
      );
    }
    const recorded = Object.fromEntries(current);
    for (const { name, type } of eligible) {
      const value = entryNamed(recorded, name);
      if (value?.[1] === type) continue;
      const list = byType.get(type) ?? [];
      list.push(value?.[0] ?? name);
      byType.set(type, list);
    }
  }

  preview(schema, held, { declared: declared.size, eligible: eligible.length }, byType, io.say);
  const count = [...byType.values()].reduce((sum, repos) => sum + repos.length, 0);
  const result: PropertiesOutput = {
    property,
    schema:
      schema === undefined
        ? { action: 'unchanged' }
        : { action: held ? 'update' : 'create', definition: schema },
    values: [...byType].flatMap(([type, repos]) =>
      repos.map((repository) => ({ repository, type })),
    ),
    outcomes: [],
  };
  if (schema === undefined && count === 0) return noted({ status: EXIT_SUCCESS, result });

  if (!options.yes) {
    const what = [
      schema === undefined ? undefined : `the "${printable(property)}" schema`,
      count === 0 ? undefined : `${count} value(s)`,
    ].filter(Boolean);
    const answer = await confirm(
      `Write ${what.join(' and ')} to ${printable(scope.owner)}?`,
      io.asks,
    );
    if (answer !== 'yes') {
      const message = abortMessage(answer);
      io.say(message);
      return noted({
        status: EXIT_CHANGES_PENDING,
        result: { ...result, declined: true },
        error: { code: 'run.declined', message },
      });
    }
  }

  const outcomes: PropertyOutcome[] = result.outcomes;
  if (schema !== undefined) {
    try {
      await putPropertySchema(octokit, scope.owner, property, schema);
      io.say(`  schema: ${held ? 'updated' : 'created'}`);
      outcomes.push({ target: 'schema', outcome: 'applied' });
    } catch (error) {
      const reason = (error as Error).message;
      complain(`  schema: FAILED — ${printable(reason)}`);
      outcomes.push({ target: 'schema', outcome: 'failed', error: reason });
      return noted({
        status: EXIT_FAILED,
        result,
        error: { code: errorCode(error), message: reason },
      });
    }
  }
  if (count === 0) return noted({ status: EXIT_SUCCESS, result });

  io.say('');
  let failures = 0;
  let code: ErrorCode | undefined;
  for (const [type, repos] of byType) {
    /**
     * The endpoint takes thirty repositories at a time, and an organization
     * with more than thirty of one type is the ordinary case rather than the
     * edge one — sending them all in a single request would fail for the
     * organizations that most need this command.
     */
    for (let start = 0; start < repos.length; start += MAX_REPOSITORIES_PER_BATCH) {
      const batch = repos.slice(start, start + MAX_REPOSITORIES_PER_BATCH);
      const written = { target: 'values' as const, type, repositories: batch };
      try {
        await setPropertyValues(octokit, scope.owner, batch, [
          { property_name: property, value: type },
        ]);
        io.say(`  ${printable(type)}: ${batch.map(printable).join(', ')}`);
        outcomes.push({ ...written, outcome: 'applied' });
      } catch (error) {
        failures++;
        code ??= errorCode(error);
        const reason = (error as Error).message;
        io.say(`  ${printable(type)}: FAILED — ${printable(reason)}`);
        outcomes.push({ ...written, outcome: 'failed', error: reason });
      }
    }
  }

  io.say('');
  const message = failures === 0 ? 'Property values recorded.' : `${failures} failed — see above.`;
  io.say(message);
  return noted(
    failures === 0
      ? { status: EXIT_SUCCESS, result }
      : { status: EXIT_FAILED, result, error: { code: code ?? 'github.error', message } },
  );
}

/** Say on stderr why nothing can be done. */
function refuse(
  code: ErrorCode,
  text: string,
  status: number = EXIT_USAGE_ERROR,
): OwnerRun<PropertiesOutput> {
  complain(text);
  return { status, error: { code, message: text.trim() } };
}

/** Print what a run would write, before anything is written. */
function preview(
  schema: Record<string, unknown> | undefined,
  held: ExistingProperty | undefined,
  repos: { declared: number; eligible: number },
  byType: ReadonlyMap<string, readonly string[]>,
  say: Io['say'],
): void {
  if (schema === undefined) {
    say('  schema: up to date');
  } else if (held === undefined) {
    say(`  schema: to be created: ${printable(describeDefinition(schema))}`);
  } else {
    say(
      `  schema: to be updated: ${printable(describeDefinition(held))} -> ` +
        printable(describeDefinition(schema)),
    );
  }

  if (repos.declared === 0) {
    say('\nNo repos.<name>.type declared, so no values to record.');
  } else if (repos.eligible === 0) {
    say('\nNo values to record.');
  } else if (byType.size === 0) {
    say(
      `\nEvery declared type is already recorded.${schema === undefined ? ' Nothing to do.' : ''}`,
    );
  } else {
    say('\nValues to record:');
    for (const [type, repos] of byType) {
      say(`  ${printable(type)}: ${repos.map((repo) => printable(repo)).join(', ')}`);
    }
  }
}
