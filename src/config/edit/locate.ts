/** Finding the file of a configuration that holds a key. */

import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve as resolvePath, sep } from 'node:path';
import { parse } from 'yaml';
import { external } from '../../report/format.js';
import { sameName } from '../../core/names.js';
import { loadConfigWithSources } from '../resolve.js';
import { isMapping, valueAt } from './data.js';
import type { EditKey, EditStep, LocateResult, SourceFile } from '../../types/index.js';

/** The files of a configuration, the one with the highest precedence last. */
function filesOf(path: string): SourceFile[] {
  const data = parse(readFileSync(path, 'utf8'), { logLevel: 'error' }) as { imports?: string[] };
  const imported = (data.imports ?? []).flatMap((written) =>
    filesOf(resolvePath(dirname(path), written)),
  );
  return [...imported, { path, data }];
}

/** How many of the steps of a path a document declares, and what the last one holds. */
function declared(data: unknown, steps: readonly EditStep[]): { depth: number; value: unknown } {
  let value = data;
  let depth = 0;
  for (const step of steps) {
    const next = valueAt(value, [step]);
    if (next === undefined) break;
    value = next;
    depth += 1;
  }
  return { depth, value };
}

/**
 * Choose the file to edit for a key.
 *
 * The candidates are the file given and everything it imports. The one that
 * already declares the longest part of the path is chosen, and between several
 * the one with the highest precedence; when none declares any of it, the file
 * given. In a configuration with `owners`, only the block of the owner is looked
 * at: what is at the root is shared between accounts.
 *
 * @param configPath - The root configuration file.
 * @param owner - The login of the account.
 * @param key - The parsed key.
 * @returns The target, or a refusal when the account is not declared or the file
 *   is outside the folder of the file given.
 * @throws ConfigError when the configuration does not load.
 */
export function locateEdit(configPath: string, owner: string, key: EditKey): LocateResult {
  const root = resolvePath(configPath);
  const { config, singleOwnerForm } = loadConfigWithSources(root);
  const scope = config.owners.find((candidate) => sameName(candidate.owner, owner));
  if (!scope) {
    return {
      ok: false,
      refusal: {
        reason: 'unknown-owner',
        detail: `the configuration declares no owner "${external(owner)}"`,
      },
    };
  }

  const prefix: EditStep[] = singleOwnerForm
    ? []
    : [
        { kind: 'key', name: 'owners' },
        { kind: 'key', name: scope.owner, foldsCase: true },
      ];
  const files = filesOf(root).map(({ path, data }) => {
    const block = prefix.length === 0 ? data : valueAt(data, prefix);
    return { path, ...declared(isMapping(block) ? block : {}, key.steps) };
  });

  let chosen = files.length - 1;
  let best = 0;
  for (const [index, file] of files.entries()) {
    if (file.depth > 0 && file.depth >= best) {
      chosen = index;
      best = file.depth;
    }
  }
  const file = (files[chosen] as (typeof files)[number]).path;

  const real = realpathSync.native(file);
  const fromFolder = relative(dirname(realpathSync.native(root)), real);
  if (fromFolder === '..' || fromFolder.startsWith(`..${sep}`) || isAbsolute(fromFolder)) {
    const where = lstatSync(file).isSymbolicLink()
      ? `a linked file: ${external(file)} leads to ${external(real)}`
      : external(file);
    return {
      ok: false,
      refusal: {
        reason: 'shared',
        file,
        detail:
          `"${external(key.text)}" is declared in ${where}, which is outside the folder ` +
          `of the configuration and can be shared`,
      },
    };
  }

  const overriding = files
    .slice(chosen + 1)
    .reverse()
    .find(
      (later) =>
        later.path !== file &&
        later.depth > 0 &&
        (later.value === null || Array.isArray(later.value)),
    )?.path;

  return {
    ok: true,
    target: {
      file,
      steps: [...prefix, ...key.steps],
      keep: prefix.length + key.keep,
      ...(overriding === undefined ? {} : { overriding }),
    },
  };
}
