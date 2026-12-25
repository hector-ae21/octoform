import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'yaml';
import { editYaml } from '../src/config/edit/text.js';
import type { EditOperation, EditStep } from '../src/types/index.js';
import { randomFor, type Random } from './generators.js';

const SEEDS = 3000;
const NAMES = ['a', 'b', 'c d', 'é', 'on', '1'] as const;
const SCALARS = [true, false, 0, 7, 'x', 'two words', 'true', 'a: b', '# c', "it's", '', 'ü'];

type Value = unknown;
type Path = string[];

/** A line of a generated file and the path of what it belongs to. */
interface Line {
  text: string;
  path: Path;
}

interface Layout {
  step: number;
  listOffset: number;
}

function value(random: Random, depth: number): Value {
  const roll = random.int(depth > 2 ? 2 : 5);
  if (roll === 2) return random.subset(['p', 'q', 'r']);
  if (roll >= 3) {
    return Object.fromEntries(random.subset(NAMES).map((name) => [name, value(random, depth + 1)]));
  }
  return random.pick(SCALARS);
}

const written = (held: Value): string => JSON.stringify(held);

/** Render a mapping as an author might, with comments, blank lines and some flow. */
function render(
  random: Random,
  mapping: Record<string, Value>,
  path: Path,
  indent: number,
  layout: Layout,
): Line[] {
  const lines: Line[] = [];
  for (const [name, held] of Object.entries(mapping)) {
    const own = [...path, name];
    const pad = ' '.repeat(indent);
    if (random.int(5) === 0) {
      lines.push({ text: `${pad}# above ${name}`, path: [...path, '#'] });
    }
    if (random.int(8) === 0) lines.push({ text: '', path: [...path, '#'] });
    const beside = random.int(4) === 0 ? ' # beside' : '';
    const head = `${pad}${JSON.stringify(name)}:`;
    const collection = typeof held === 'object' && held !== null;
    if (!collection || Object.keys(held).length === 0 || random.int(6) === 0) {
      lines.push({ text: `${head} ${written(held)}${beside}`, path: own });
    } else if (Array.isArray(held)) {
      lines.push({ text: `${head}${beside}`, path: own });
      const dash = ' '.repeat(indent + layout.listOffset);
      for (const item of held) lines.push({ text: `${dash}- ${written(item)}`, path: own });
    } else {
      lines.push({ text: `${head}${beside}`, path: own });
      lines.push(
        ...render(random, held as Record<string, Value>, own, indent + layout.step, layout),
      );
    }
  }
  return lines;
}

const isMapping = (held: Value): held is Record<string, Value> =>
  typeof held === 'object' && held !== null && !Array.isArray(held);

/** A path that exists, or one that goes on from a mapping that does. */
function pickPath(random: Random, document: Record<string, Value>): Path {
  const path: Path = [];
  let held: Value = document;
  while (isMapping(held)) {
    const keys = Object.keys(held);
    if (keys.length === 0 || random.int(5) === 0) {
      path.push('new');
      if (random.bool()) path.push('deeper');
      return path;
    }
    const key = random.pick(keys);
    path.push(key);
    held = held[key];
    if (random.int(4) === 0) return path;
  }
  return path;
}

function operationFor(random: Random, held: Value): EditOperation {
  if (Array.isArray(held) && random.bool()) {
    return random.bool()
      ? { op: 'add', value: random.pick(['p', 'z']) }
      : { op: 'remove', value: random.pick(['p', 'q']) };
  }
  return random.int(3) === 0 ? { op: 'unset' } : { op: 'set', value: value(random, 1) };
}

/** The edit on plain data, written here on its own to judge the editor by. */
function oracle(held: Value, path: Path, operation: EditOperation): Value {
  const [name = '', ...rest] = path;
  const mapping = isMapping(held) ? { ...held } : {};
  if (rest.length > 0) {
    if (!(name in mapping) && (operation.op === 'unset' || operation.op === 'remove')) return held;
    mapping[name] = oracle(mapping[name], rest, operation);
    return mapping;
  }
  const list = mapping[name] as Value[] | undefined;
  if (operation.op === 'unset') delete mapping[name];
  if (operation.op === 'set') mapping[name] = operation.value;
  if (operation.op === 'add' && !list?.includes(operation.value)) {
    mapping[name] = [...(list ?? []), operation.value];
  }
  if (operation.op === 'remove' && list) {
    mapping[name] = list.filter((item) => item !== operation.value);
  }
  return mapping;
}

/** A document without the empty mappings a removal may or may not leave. */
function pruned(held: Value): Value {
  if (!isMapping(held)) return held;
  return Object.fromEntries(
    Object.entries(held).flatMap(([name, inner]) => {
      const left = pruned(inner);
      return isMapping(left) && Object.keys(left).length === 0 ? [] : [[name, left]];
    }),
  );
}

const startsWith = (path: Path, start: Path): boolean =>
  start.every((name, index) => path[index] === name);

test(`random edits of random files, ${SEEDS} seeds`, () => {
  let changed = 0;
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const random = randomFor(seed);
    const document = Object.fromEntries(
      random.subset(NAMES).map((name) => [name, value(random, 0)]),
    );
    if (Object.keys(document).length === 0) continue;
    const layout = { step: random.pick([2, 4]), listOffset: random.pick([0, 2]) };
    const lines = render(random, document, [], 0, layout);
    const eol = random.bool() ? '\n' : '\r\n';
    const raw = lines.map((line) => line.text).join(eol) + (random.bool() ? eol : '');

    const path = pickPath(random, document);
    let held: Value = document;
    for (const name of path) held = isMapping(held) ? held[name] : undefined;
    const operation = operationFor(random, held);
    const steps: EditStep[] = path.map((name) => ({ kind: 'key', name }));
    const context = `seed ${seed}: ${JSON.stringify({ raw, path, operation })}`;

    const result = editYaml(raw, steps, operation);
    assert.ok(result.ok, `${context} ${result.ok ? '' : result.refusal.detail}`);
    const expected = oracle(document, path, operation);
    assert.deepEqual(pruned(parse(result.text) ?? {}), pruned(expected), context);
    assert.deepEqual(editYaml(result.text, steps, operation), result, context);

    if (result.text !== raw) changed += 1;
    if (raw.includes('\r\n')) assert.doesNotMatch(result.text, /(?<!\r)\n/, context);
    else if (eol === '\n') assert.doesNotMatch(result.text, /\r/, context);

    /** Every line that is not on the way to the edit, or inside it, is still there, in order. */
    const after = result.text.split(/\r?\n/);
    let at = 0;
    for (const line of lines) {
      if (startsWith(line.path, path) || startsWith(path, line.path)) continue;
      const found = after.indexOf(line.text, at);
      assert.ok(found >= 0, `${context}\nlost "${line.text}" in ${JSON.stringify(result.text)}`);
      at = found + 1;
    }
  }
  assert.ok(changed > SEEDS / 2, `only ${changed} edits changed anything`);
});
