/** The text form of an edit: the lines of the file it changes. */

import { findCredentialShapedValue } from '../config/credential-scan.js';
import { printable } from './format.js';
import type { LineChange } from '../types/index.js';

/** Unchanged lines shown around a changed one. */
const CONTEXT = 3;

/** Above this many cells the changed region is shown as removed and added whole. */
const LIMIT = 4_000_000;

function linesOf(text: string): string[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

/** A line as it may be shown: escaped, and left out when it looks like a credential. */
function shown(line: string): string {
  return findCredentialShapedValue(line) === undefined
    ? printable(line)
    : '(a line that holds what looks like a credential)';
}

/** The longest run of lines two regions share, in order, as the steps between them. */
function middle(before: readonly string[], after: readonly string[]): LineChange[] {
  const removed = (text: string): LineChange => ({ kind: 'removed', text });
  const added = (text: string): LineChange => ({ kind: 'added', text });
  const [rows, columns] = [before.length + 1, after.length + 1];
  if (rows * columns > LIMIT) return [...before.map(removed), ...after.map(added)];
  const longest = new Uint32Array(rows * columns);
  const at = (i: number, j: number): number => longest[i * columns + j] ?? 0;
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      longest[i * columns + j] =
        before[i] === after[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const steps: LineChange[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      steps.push({ kind: 'same', text: before[i] as string });
      i += 1;
      j += 1;
    } else if (i < before.length && (j === after.length || at(i + 1, j) >= at(i, j + 1))) {
      steps.push(removed(before[i] as string));
      i += 1;
    } else {
      steps.push(added(after[j] as string));
      j += 1;
    }
  }
  return steps;
}

/** Every line of both texts, marked as kept, removed or added, safe to show. */
export function lineChanges(before: string, after: string): LineChange[] {
  const [old, next] = [linesOf(before), linesOf(after)];
  let start = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start += 1;
  let end = 0;
  while (
    end < old.length - start &&
    end < next.length - start &&
    old[old.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end += 1;
  }
  const same = (text: string): LineChange => ({ kind: 'same', text });
  return [
    ...old.slice(0, start).map(same),
    ...middle(old.slice(start, old.length - end), next.slice(start, next.length - end)),
    ...old.slice(old.length - end).map(same),
  ].map(({ kind, text }) => ({ kind, text: shown(text) }));
}

/** The changed lines in unified form, with the lines around them. */
export function unifiedDifference(changes: readonly LineChange[]): string[] {
  const near = changes.map((_change, index) =>
    changes
      .slice(Math.max(0, index - CONTEXT), index + CONTEXT + 1)
      .some((other) => other.kind !== 'same'),
  );
  const marks = { same: ' ', removed: '-', added: '+' };
  const out: string[] = [];
  let [oldLine, newLine] = [1, 1];
  let index = 0;
  while (index < changes.length) {
    if (!near[index]) {
      index += 1;
      oldLine += 1;
      newLine += 1;
      continue;
    }
    let stop = index;
    while (near[stop]) stop += 1;
    const hunk = changes.slice(index, stop);
    const olds = hunk.filter((line) => line.kind !== 'added').length;
    const news = hunk.filter((line) => line.kind !== 'removed').length;
    out.push(
      `@@ -${olds === 0 ? oldLine - 1 : oldLine},${olds} +${news === 0 ? newLine - 1 : newLine},${news} @@`,
    );
    out.push(...hunk.map((line) => `${marks[line.kind]}${line.text}`));
    index = stop;
    oldLine += olds;
    newLine += news;
  }
  return out;
}
