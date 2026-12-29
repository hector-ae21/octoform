import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const image =
  'ghcr.io/plantuml/plantuml@sha256:47870c1f76cfb3747bc7090bfe83013a4e3105b5a0bb1515e2baf5d3e2b3ee9d';
const directory = resolve(root, 'docs/_assets/diagrams');
const sources = readdirSync(join(directory, 'sources'))
  .filter((file) => file.endsWith('.puml'))
  .sort();
const check = process.argv.includes('--check');
/** One run of PlantUML for each look: the end of the file name and the flags. */
const looks = [{ suffix: '', flags: [] }];

if (sources.length === 0) throw new Error('No PlantUML sources were found.');

const stale = [];
for (const look of looks) {
  const work = mkdtempSync(join(directory, '.render-'));
  try {
    const run = spawnSync(
      'docker',
      [
        'run',
        '--rm',
        '--volume',
        `${root}:/workspace`,
        '--workdir',
        '/workspace',
        image,
        '-tsvg',
        '-charset',
        'UTF-8',
        ...look.flags,
        '-o',
        `../${work.slice(directory.length + 1)}`,
        ...sources.map((source) => `docs/_assets/diagrams/sources/${source}`),
      ],
      { cwd: root, encoding: 'utf8' },
    );
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(run.stderr || run.stdout);
    for (const source of sources) {
      const name = source.replace(/\.puml$/, '');
      const drawn = readFileSync(join(work, `${name}.svg`), 'utf8');
      if (!drawn || /An error has occ?urr?ed/i.test(drawn)) {
        throw new Error(`PlantUML did not draw ${source}. Run it again; it can run out of memory.`);
      }
      const output = `${name}${look.suffix}.svg`;
      const path = join(directory, output);
      if (!check) writeFileSync(path, drawn);
      else if (!existsSync(path) || lines(readFileSync(path, 'utf8')) !== lines(drawn)) {
        stale.push(output);
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (stale.length > 0) {
  console.error(`Stale diagrams: ${stale.join(', ')}. Run "npm run diagrams".`);
  process.exitCode = 1;
} else {
  console.log(`${check ? 'Checked' : 'Rendered'} ${sources.length} PlantUML sources.`);
}

function lines(text) {
  return text.replaceAll('\r\n', '\n');
}
