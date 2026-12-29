import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const defaultRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const root = resolve(process.argv[2] ?? defaultRoot);
const workflowDirectory = resolve(root, '.github', 'workflows');
const workflowNames = (await readdir(workflowDirectory))
  .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
  .sort();
const violations = [];

for (const workflowName of workflowNames) {
  const path = resolve(workflowDirectory, workflowName);
  const source = await readFile(path, 'utf8');
  const workflow = parse(source);
  const label = `.github/workflows/${workflowName}`;

  if (!isObject(workflow)) {
    violations.push(`${label}: workflow root must be a mapping`);
    continue;
  }
  if (!isObject(workflow.permissions) || Object.keys(workflow.permissions).length !== 0) {
    violations.push(`${label}: top-level permissions must be an empty mapping`);
  }
  if (!isObject(workflow.concurrency) || typeof workflow.concurrency.group !== 'string') {
    violations.push(`${label}: concurrency must define a group`);
  }
  if (!isObject(workflow.jobs) || Object.keys(workflow.jobs).length === 0) {
    violations.push(`${label}: jobs must be a non-empty mapping`);
    continue;
  }

  for (const [jobName, job] of Object.entries(workflow.jobs)) {
    const jobLabel = `${label}:${jobName}`;
    if (!isObject(job)) {
      violations.push(`${jobLabel}: job must be a mapping`);
      continue;
    }
    if (job.uses !== undefined) {
      verifyWorkflowCall(job, jobLabel, violations);
      continue;
    }
    if (!Number.isInteger(job['timeout-minutes']) || job['timeout-minutes'] <= 0) {
      violations.push(`${jobLabel}: timeout-minutes must be a positive integer`);
    }
    if (!isObject(job.permissions)) {
      violations.push(`${jobLabel}: permissions must be an explicit mapping`);
    }
    if (!Array.isArray(job.steps)) {
      violations.push(`${jobLabel}: steps must be an array`);
      continue;
    }

    for (const [index, step] of job.steps.entries()) {
      if (!isObject(step)) continue;
      const stepLabel = `${jobLabel}:step ${index + 1}`;
      if (typeof step.run === 'string') {
        const shell = step.shell ?? job.defaults?.run?.shell ?? workflow.defaults?.run?.shell;
        verifyRunScript(step.run, shell, stepLabel, violations);
      }
      if (typeof step.uses !== 'string') continue;
      const reference = step.uses;
      if (!reference.startsWith('./') && !/@[0-9a-f]{40}$/.test(reference)) {
        violations.push(`${stepLabel}: external action must use a complete commit SHA`);
      }
      if (reference.startsWith('actions/checkout@')) {
        if (!isObject(step.with) || typeof step.with['persist-credentials'] !== 'boolean') {
          violations.push(`${stepLabel}: checkout must set persist-credentials explicitly`);
        }
      }
      if (reference.startsWith('actions/setup-node@') && step.with?.cache === 'npm') {
        if (step.with['cache-dependency-path'] !== 'package-lock.json') {
          violations.push(`${stepLabel}: npm cache must be keyed by package-lock.json`);
        }
      }
    }
  }

  if (workflowName === 'api-contract-drift.yml') {
    verifyContractDriftWorkflow(workflow, label, source, violations);
  }
  if (workflowName === 'release.yml') {
    verifyReleaseWorkflow(workflow, label, violations);
  }
}

if (violations.length > 0) {
  throw new Error(
    `Workflow policy violations:\n${violations.map((violation) => `- ${violation}`).join('\n')}`,
  );
}

console.log(`${workflowNames.length} workflows satisfy the security and reproducibility policy.`);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A call to a reusable workflow: pinned, without steps or secrets, and read only. */
function verifyWorkflowCall(job, label, violations) {
  if (typeof job.uses !== 'string' || !/@[0-9a-f]{40}$/.test(job.uses)) {
    violations.push(`${label}: reusable workflow must use a complete commit SHA`);
  }
  if (job.steps !== undefined) {
    violations.push(`${label}: a job that calls a workflow must not have steps`);
  }
  if (!isObject(job.permissions)) {
    violations.push(`${label}: permissions must be an explicit mapping`);
  } else if (Object.values(job.permissions).some((access) => !['read', 'none'].includes(access))) {
    violations.push(`${label}: a job that calls a workflow may only read`);
  }
  if (job.secrets !== undefined) {
    violations.push(`${label}: a job that calls a workflow must not pass secrets`);
  }
}

function verifyRunScript(script, shell, label, violations) {
  const commands = script.replace(/^\s*#.*$/gm, '');
  const pipe = commands.search(/(?<![|>\\])\|(?!\|)/);
  const pipefail = commands.search(/^\s*set\s+-[a-z]*o\s+pipefail\b/m);
  if (pipe !== -1 && shell !== 'bash' && (pipefail === -1 || pipefail > pipe)) {
    violations.push(`${label}: pipes a command without pipefail`);
  }
  if (commands.includes('--generate-notes')) {
    violations.push(`${label}: must not generate release notes; publish the CHANGELOG section`);
  }
}

function verifyReleaseWorkflow(workflow, label, violations) {
  const jobs = Object.entries(workflow.jobs).filter(([, job]) => isObject(job));
  const publishers = jobs.filter(([, job]) => job.permissions?.['id-token'] === 'write');
  if (publishers.length !== 1) {
    violations.push(`${label}: exactly one job must have id-token: write`);
  }

  for (const [jobName, job] of jobs) {
    const commands = npmCommands(job);
    const publishes = job.permissions?.['id-token'] === 'write';
    const written = ['contents', 'packages'].find((scope) => job.permissions?.[scope] === 'write');
    for (const { line, command } of commands) {
      const installs = ['ci', 'install', 'i', 'add', 'run', 'run-script'].includes(command);
      if (publishes && installs && !isPinnedNpmUpgrade(line)) {
        violations.push(`${label}:${jobName}: a job with id-token: write must not run: ${line}`);
      } else if (written && !publishes && installs) {
        violations.push(`${label}:${jobName}: a job with ${written}: write must not run: ${line}`);
      }
      if (publishes && command === 'publish' && !/\s--ignore-scripts(?=\s|$)/.test(line)) {
        violations.push(`${label}:${jobName}: npm publish must use --ignore-scripts`);
      }
    }
  }
}

function npmCommands(job) {
  if (!Array.isArray(job.steps)) return [];
  return job.steps
    .filter((step) => typeof step?.run === 'string')
    .flatMap((step) =>
      step.run
        .replace(/^\s*#.*$/gm, '')
        .replace(/\\\r?\n/g, ' ')
        .split(/\r?\n|;|&&|\|\||\||\$\(/),
    )
    .flatMap((part) => {
      const line = part.trim();
      const command = /(?:^|\s)npm(?:\s+-\S+)*\s+([a-z-]+)/.exec(line)?.[1];
      return command ? [{ line, command }] : [];
    });
}

/** The npm CLI itself, at an exact version, is what trusted publishing needs. */
function isPinnedNpmUpgrade(line) {
  return /^npm install --global --ignore-scripts npm@\d+\.\d+\.\d+$/.test(line);
}

function verifyContractDriftWorkflow(workflow, label, source, violations) {
  const audit = workflow.jobs?.audit;
  if (!isObject(audit)) return;
  if (audit.permissions?.contents !== 'read' || audit.permissions?.issues !== 'write') {
    violations.push(`${label}:audit must limit permissions to contents:read and issues:write`);
  }

  const compare = audit.steps?.find((step) => step?.id === 'compare');
  if (!isObject(compare) || compare['continue-on-error'] !== true) {
    violations.push(`${label}:audit must preserve the comparison outcome for issue reporting`);
  }

  for (const required of [
    'actions/upload-artifact@',
    'scripts/github-api-drift-issue.mjs',
    'gh issue create',
    'gh issue edit',
    'gh issue close',
    "steps.compare.outcome == 'failure'",
    'run: exit 1',
  ]) {
    if (!source.includes(required)) {
      violations.push(`${label}:audit is missing actionable drift behavior: ${required}`);
    }
  }
}
