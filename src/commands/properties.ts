import type { Octokit } from '@octokit/rest';
import {
  detectOwnerKind,
  putPropertySchema,
  readPropertyDefinitions,
  readPropertyValues,
  setPropertyValues,
} from '../github/client.js';
import {
  definitionBody,
  describeDefinition,
  sameDefinition,
} from '../resources/property-definitions/model.js';
import { MAX_REPOSITORIES_PER_BATCH } from '../resources/properties/batch.js';
import { entryNamed } from '../core/names.js';
import {
  EXIT_BLOCKED,
  EXIT_CHANGES_PENDING,
  EXIT_FAILED,
  EXIT_SUCCESS,
  EXIT_USAGE_ERROR,
} from '../cli-exit-codes.js';
import { abortMessage, confirm } from '../cli-prompt.js';
import { printable } from '../report/format.js';
import type {
  ExistingProperty,
  OwnerScope,
  PropertiesSyncOptions,
  PropertyDefinition,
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
 * Organisations only, and not because of an oversight: custom properties are
 * an organisation-level feature and a personal account has no such API. There,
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
  const property = scope.classify?.property;
  if (!property) {
    console.error('No classify.property declared in the configuration — nothing to sync.');
    return EXIT_USAGE_ERROR;
  }

  const kind = await detectOwnerKind(octokit, scope.owner);
  if (kind !== 'org') {
    console.error(
      `"${scope.owner}" is a personal account. Custom properties are an organization-only ` +
        `feature, so there is nothing to sync — declare types under repos.<name>.type instead.`,
    );
    return EXIT_USAGE_ERROR;
  }

  const allowedValues = Object.keys(scope.types ?? {});
  if (allowedValues.length === 0) {
    console.error(
      'No types declared under "types" — the allowed values of the property are taken from ' +
        'there, so there would be nothing to allow.',
    );
    return EXIT_USAGE_ERROR;
  }

  console.log(`Property "${property}" on ${scope.owner}`);
  console.log(`  allowed values: ${allowedValues.join(', ')}`);

  /**
   * The definition is read before it is written. GitHub does not document what
   * an omitted field becomes, and the description, the default and who may
   * edit the values are not this command's to change.
   */
  const definitions = await readPropertyDefinitions(octokit, scope.owner);
  if (definitions === undefined) {
    console.error(
      '  schema: FAILED — could not read the current property definitions, and writing one ' +
        'replaces every field of it.',
    );
    return EXIT_BLOCKED;
  }

  const declaredSchema: PropertyDefinition = {
    value_type: 'single_select',
    allowed_values: allowedValues,
  };
  const held = definitions[property];
  const schema =
    held && sameDefinition(held, declaredSchema) ? undefined : definitionBody(declaredSchema, held);

  const declared = new Map<string, string>();
  for (const [name, entry] of Object.entries(scope.repos ?? {})) {
    if (entry?.type) declared.set(name, entry.type);
  }

  const byType = new Map<string, string[]>();
  if (declared.size > 0) {
    const current = await readPropertyValues(octokit, scope.owner, property);
    if (current === undefined) {
      console.error(
        '  values: FAILED — could not read the recorded values, so which ones differ is unknown.',
      );
      return EXIT_BLOCKED;
    }
    const recorded = Object.fromEntries(current);
    for (const [repo, type] of declared) {
      const value = entryNamed(recorded, repo);
      if (value?.[1] === type) continue;
      const list = byType.get(type) ?? [];
      list.push(value?.[0] ?? repo);
      byType.set(type, list);
    }
  }

  preview(schema, held, declared.size, byType);
  const count = [...byType.values()].reduce((sum, repos) => sum + repos.length, 0);
  if (schema === undefined && count === 0) return EXIT_SUCCESS;

  if (!options.yes) {
    const what = [
      schema === undefined ? undefined : `the "${printable(property)}" schema`,
      count === 0 ? undefined : `${count} value(s)`,
    ].filter(Boolean);
    const answer = await confirm(`Write ${what.join(' and ')} to ${printable(scope.owner)}?`);
    if (answer !== 'yes') {
      console.log(abortMessage(answer));
      return EXIT_CHANGES_PENDING;
    }
  }

  if (schema !== undefined) {
    try {
      await putPropertySchema(octokit, scope.owner, property, schema);
      console.log(`  schema: ${held ? 'updated' : 'created'}`);
    } catch (error) {
      console.error(`  schema: FAILED — ${(error as Error).message}`);
      return EXIT_FAILED;
    }
  }
  if (count === 0) return EXIT_SUCCESS;

  console.log('');
  let failures = 0;
  for (const [type, repos] of byType) {
    /**
     * The endpoint takes thirty repositories at a time, and an organisation
     * with more than thirty of one type is the ordinary case rather than the
     * edge one — sending them all in a single request would fail for the
     * organisations that most need this command.
     */
    for (let start = 0; start < repos.length; start += MAX_REPOSITORIES_PER_BATCH) {
      const batch = repos.slice(start, start + MAX_REPOSITORIES_PER_BATCH);
      try {
        await setPropertyValues(octokit, scope.owner, batch, [
          { property_name: property, value: type },
        ]);
        console.log(`  ${type}: ${batch.join(', ')}`);
      } catch (error) {
        failures++;
        console.log(`  ${type}: FAILED — ${(error as Error).message}`);
      }
    }
  }

  console.log('');
  console.log(failures === 0 ? 'Property values recorded.' : `${failures} failed — see above.`);
  return failures === 0 ? EXIT_SUCCESS : EXIT_FAILED;
}

/** Print what a run would write, before anything is written. */
function preview(
  schema: Record<string, unknown> | undefined,
  held: ExistingProperty | undefined,
  declaredCount: number,
  byType: ReadonlyMap<string, readonly string[]>,
): void {
  if (schema === undefined) {
    console.log('  schema: up to date');
  } else if (held === undefined) {
    console.log(`  schema: to be created: ${printable(describeDefinition(schema))}`);
  } else {
    console.log(
      `  schema: to be updated: ${printable(describeDefinition(held))} -> ` +
        printable(describeDefinition(schema)),
    );
  }

  if (declaredCount === 0) {
    console.log('\nNo repos.<name>.type declared, so no values to record.');
  } else if (byType.size === 0) {
    console.log(
      `\nEvery declared type is already recorded.${schema === undefined ? ' Nothing to do.' : ''}`,
    );
  } else {
    console.log('\nValues to record:');
    for (const [type, repos] of byType) {
      console.log(`  ${printable(type)}: ${repos.map((repo) => printable(repo)).join(', ')}`);
    }
  }
}
