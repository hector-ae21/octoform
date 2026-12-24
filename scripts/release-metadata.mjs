import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const publishedPattern = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
const packagePattern = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/;

/**
 * Lists every reason the checked-in files do not describe one releasable version.
 *
 * @param release - The parsed `package.json` and `package-lock.json`, and the text of `CHANGELOG.md`.
 * @returns One message per problem; empty when the version can be released.
 */
export function checkRelease({ manifest, lock, changelog }) {
  const version = manifest.version;
  if (typeof version !== 'string' || !versionPattern.test(version)) {
    return [`package.json version ${version} is not X.Y.Z`];
  }
  const problems = [];
  if (lock.version !== version) {
    problems.push(`package-lock.json version is ${lock.version}, expected ${version}`);
  }
  const locked = lock.packages?.['']?.version;
  if (locked !== version) {
    problems.push(`package-lock.json packages[""].version is ${locked}, expected ${version}`);
  }
  const { problem } = changelogSection(changelog, version);
  if (problem) problems.push(problem);
  return problems;
}

/**
 * Extracts the body of the dated changelog section of a version.
 *
 * @param changelog - The text of `CHANGELOG.md`.
 * @param version - The version whose section is wanted.
 * @returns The section without its heading and surrounding blank lines.
 * @throws When the version does not have exactly one dated, non-empty section.
 */
export function releaseNotes(changelog, version) {
  const { problem, body } = changelogSection(changelog, version);
  if (problem) throw new Error(problem);
  return body;
}

/**
 * Reads the versions of a package that the npm registry holds.
 *
 * @param name - The package name.
 * @param options - The command runner, the pause between attempts and the number of attempts.
 * @returns The published versions; empty when the registry does not know the package.
 * @throws When no attempt produces a list of versions or a not-found answer.
 */
export async function registryVersions(name, options) {
  if (!packagePattern.test(name)) throw new Error(`${name} is not a valid package name`);
  return queryRegistry(name, 'versions', options, {
    subject: `the published versions of ${name}`,
    missing: [],
    read(stdout) {
      const versions = [parseJson(stdout)].flat();
      const valid = versions.every(
        (entry) => typeof entry === 'string' && publishedPattern.test(entry),
      );
      if (!valid) throw new Error('the answer is not a list of versions');
      return versions;
    },
  });
}

/**
 * Reads the commit that a published version was packed from.
 *
 * @param name - The package name.
 * @param version - The published version.
 * @param options - The command runner, the pause between attempts and the number of attempts.
 * @returns The recorded `gitHead`, or `undefined` when the registry records none.
 * @throws When no attempt produces a readable answer.
 */
export async function registryGitHead(name, version, options) {
  if (!packagePattern.test(name)) throw new Error(`${name} is not a valid package name`);
  if (!versionPattern.test(version)) throw new Error(`${version} is not X.Y.Z`);
  return queryRegistry(`${name}@${version}`, 'gitHead', options, {
    subject: `the commit of ${name}@${version}`,
    missing: undefined,
    read(stdout) {
      if (!stdout.trim()) return undefined;
      const gitHead = parseJson(stdout);
      if (typeof gitHead !== 'string') throw new Error('the answer is not a commit');
      return gitHead;
    },
  });
}

/**
 * Chooses the npm dist-tag of a version that is being released.
 *
 * A version that the registry already holds is accepted only when it was packed
 * from the commit being released, so that an interrupted release can be finished.
 *
 * @param version - The `X.Y.Z` version being released.
 * @param published - Every version already on the registry; prereleases are not compared.
 * @param origin - The `gitHead` recorded for this version and the commit being released.
 * @returns `latest` for the highest version overall, otherwise the tag of its major line,
 * and whether the version is already published.
 * @throws When the version is already published and was not packed from that commit.
 */
export function distTag(version, published, { gitHead, commit } = {}) {
  const isPublished = published.includes(version);
  if (isPublished && (!gitHead || gitHead !== commit)) {
    const origin = gitHead ? `commit ${gitHead}` : 'an unrecorded commit';
    throw new Error(`${version} is already published from ${origin}`);
  }
  const isHighest = published
    .filter((entry) => entry !== version && versionPattern.test(entry))
    .every((entry) => compareVersions(version, entry) > 0);
  const tag = isHighest ? 'latest' : `v${version.split('.')[0]}x`;
  return { tag, isHighest, published: isPublished };
}

async function queryRegistry(spec, field, options = {}, { subject, missing, read }) {
  const { run = npmView, wait = pause, attempts = 3 } = options;
  let reason;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const result = run(spec, field);
    if (result.status === 0) {
      try {
        return read(result.stdout);
      } catch (error) {
        reason = error.message;
      }
    } else {
      const failure = parseJson(result.stdout)?.error;
      if (failure?.code === 'E404' || /\bcode E404\b/.test(result.stderr)) return missing;
      reason =
        result.error?.message ||
        failure?.summary ||
        result.stderr.trim() ||
        `npm exited with status ${result.status}`;
    }
    if (attempt < attempts) await wait(attempt);
  }
  throw new Error(`Could not read ${subject}: ${reason}`);
}

function changelogSection(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const prefix = `## [${version}]`;
  const headings = lines.flatMap((line, index) => (line.startsWith(prefix) ? [index] : []));
  if (headings.length === 0) return { problem: `CHANGELOG.md has no heading for ${version}` };
  if (headings.length > 1) {
    return { problem: `CHANGELOG.md has ${headings.length} headings for ${version}` };
  }
  const start = headings[0];
  const date = /^ - (\d{4}-\d{2}-\d{2})\s*$/.exec(lines[start].slice(prefix.length))?.[1];
  if (!date || !isCalendarDate(date)) {
    return { problem: `CHANGELOG.md heading for ${version} must end in " - " and a valid date` };
  }
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  const body = lines
    .slice(start + 1, end === -1 ? undefined : end)
    .join('\n')
    .trim();
  if (!body) return { problem: `CHANGELOG.md section for ${version} is empty` };
  return { body };
}

function isCalendarDate(date) {
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}

function compareVersions(left, right) {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function parseJson(source) {
  try {
    return JSON.parse(source);
  } catch {
    return undefined;
  }
}

/** On Windows `npm` is a batch file, which only starts through a shell. */
function npmView(spec, field) {
  const args = ['view', spec, field, '--json'];
  const options = { encoding: 'utf8', timeout: 60_000 };
  return process.platform === 'win32'
    ? spawnSync(['npm', ...args].join(' '), { ...options, shell: true })
    : spawnSync('npm', args, options);
}

function pause(attempt) {
  return delay(attempt * 2000);
}

function headCommit() {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Could not read the commit being released');
  return result.stdout.trim();
}

async function readText(file) {
  return readFile(resolve(root, file), 'utf8');
}

async function main(command) {
  const manifest = JSON.parse(await readText('package.json'));
  if (command === 'check') {
    const problems = checkRelease({
      manifest,
      lock: JSON.parse(await readText('package-lock.json')),
      changelog: await readText('CHANGELOG.md'),
    });
    if (problems.length > 0) return problems;
    console.log(`${manifest.name}@${manifest.version} is consistent and documented.`);
  } else if (command === 'notes') {
    console.log(releaseNotes(await readText('CHANGELOG.md'), manifest.version));
  } else if (command === 'dist-tag') {
    if (!versionPattern.test(manifest.version)) {
      return [`package.json version ${manifest.version} is not X.Y.Z`];
    }
    const { name, version } = manifest;
    const versions = await registryVersions(name);
    const origin = versions.includes(version)
      ? { gitHead: await registryGitHead(name, version), commit: headCommit() }
      : {};
    const { tag, isHighest, published } = distTag(version, versions, origin);
    console.log(`tag=${tag}\nis_highest=${isHighest}\npublished=${published}`);
  } else {
    return ['Usage: node scripts/release-metadata.mjs check|notes|dist-tag'];
  }
  return [];
}

function report(problems) {
  const prefix = process.env.GITHUB_ACTIONS ? '::error::' : 'error: ';
  for (const problem of problems) console.error(`${prefix}${problem.replace(/\s+/g, ' ')}`);
  if (problems.length > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    report(await main(process.argv[2]));
  } catch (error) {
    report([error instanceof Error ? error.message : String(error)]);
  }
}
