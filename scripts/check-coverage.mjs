import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const project = resolve(fileURLToPath(new URL('..', import.meta.url)));
const { values, positionals } = parseArgs({
  options: {
    root: { type: 'string', default: project },
    floor: { type: 'string', default: join(project, 'scripts/coverage-floor.json') },
  },
  allowPositionals: true,
});
const root = resolve(values.root);
const metrics = [
  ['lines', 'coveredLineCount', 'totalLineCount'],
  ['branches', 'coveredBranchCount', 'totalBranchCount'],
  ['functions', 'coveredFunctionCount', 'totalFunctionCount'],
];

/** How far above its floor a measure may sit before raising the floor is advised. */
const SLACK = 2;

const summary = JSON.parse(readFileSync(resolve(positionals[0] ?? ''), 'utf8'));
const floor = JSON.parse(readFileSync(resolve(values.floor), 'utf8'));
const sources = new Map(
  summary.files
    .map((file) => [relative(root, file.path).split(sep).join('/'), file])
    .filter(([path]) => path.startsWith('src/') && path.endsWith('.ts')),
);

const problems = [];
const advice = [];
for (const path of unloaded()) {
  problems.push(`No test loads ${path}, so its coverage cannot be measured.`);
}

const width = Math.max(...[...sources.keys()].map((path) => path.length), 'all files'.length);
const row = (name, cells) =>
  `${name.padEnd(width)}  ${cells.map((cell) => cell.padStart(9)).join('  ')}`;
const shares = (files) => metrics.map((metric) => share(files, metric));

console.log(
  `\n${row(
    'file',
    metrics.map(([name]) => name),
  )}`,
);
for (const [path, file] of [...sources].sort(([left], [right]) => left.localeCompare(right))) {
  console.log(
    row(
      path,
      shares([file]).map((value) => value.toFixed(2)),
    ),
  );
}
const totals = shares([...sources.values()]);
console.log(
  row(
    'all files',
    totals.map((value) => value.toFixed(2)),
  ),
);

for (const [index, [name]] of metrics.entries()) {
  const measured = totals[index];
  const minimum = floor[name];
  if (!Number.isInteger(minimum)) {
    problems.push(`The floor for ${name} must be a whole percentage.`);
  } else if (measured < minimum) {
    problems.push(`${name} coverage is ${measured.toFixed(2)}%, under the floor of ${minimum}%.`);
  } else if (measured >= minimum + SLACK) {
    advice.push(
      `${name} coverage is ${measured.toFixed(2)}%, well above the floor of ${minimum}%. ` +
        `Raise the floor to ${Math.floor(measured)}.`,
    );
  }
}

const notice = process.env.GITHUB_ACTIONS === 'true' ? '::notice::' : '';
for (const line of advice) console.log(`${notice}${line}`);

if (problems.length > 0) {
  console.error(`\n${problems.join('\n')}`);
  process.exitCode = 1;
}

/** The covered percentage of one measure over several files, `100` when there is nothing. */
function share(files, [, covered, total]) {
  const sum = (key) => files.reduce((held, file) => held + file[key], 0);
  return sum(total) === 0 ? 100 : (sum(covered) / sum(total)) * 100;
}

/** Sources that compile to running code and that the report does not mention. */
function unloaded() {
  const source = join(root, 'src');
  return readdirSync(source, { recursive: true })
    .map((name) => String(name).split(sep).join('/'))
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.d.ts'))
    .filter((name) => !sources.has(`src/${name}`) && hasCode(name))
    .map((name) => `src/${name}`)
    .sort();
}

/** Whether the compiled form of a source does anything. A module of types does not. */
function hasCode(name) {
  const compiled = join(root, '.test-build/src', name.replace(/\.ts$/, '.js'));
  if (!existsSync(compiled)) return true;
  return (
    readFileSync(compiled, 'utf8')
      .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')
      .replace(/export\s*\{\s*\};?/g, '')
      .replace(/export\s*\*\s*from\s*'[^']+';/g, '')
      .trim() !== ''
  );
}
