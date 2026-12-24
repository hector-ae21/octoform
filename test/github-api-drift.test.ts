import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';

const script = resolve(process.cwd(), 'scripts/check-github-api-drift.mjs');

test('an unchanged REST and GraphQL contract passes without rewriting evidence', async () => {
  const result = await runAudit(baselineRest(), [graphqlField('updateRepository')]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.report, /REST \| 1 \| 1 \| 0 \| 0 \| 0/);
  assert.match(result.report, /GraphQL mutations \| 1 \| 1 \| 0 \| 0 \| 0/);
  assert.match(result.report, /No contract drift detected/);
});

test('new operations and structural contract changes require review', async () => {
  const current = baselineRest();
  const repositoryPath = current.paths['/repos/{owner}/{repo}'];
  assert.ok(repositoryPath);
  repositoryPath.post = {
    operationId: 'repos/update',
    responses: { '200': { description: 'Updated' } },
  };
  current.components.schemas.Repository.properties.id.type = 'string';
  const result = await runAudit(current, [
    {
      ...graphqlField('updateRepository'),
      isDeprecated: true,
      deprecationReason: 'Use updateRepo',
    },
    graphqlField('createRepository'),
  ]);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.report, /REST \| 1 \| 2 \| 1 \| 0 \| 1/);
  assert.match(result.report, /GraphQL mutations \| 1 \| 2 \| 1 \| 0 \| 1/);
  assert.match(result.report, /POST \/repos\/\{owner\}\/\{repo\}/);
  assert.match(result.report, /createRepository/);
});

test('a change in the permissions GitHub lists for an implemented route requires review', async () => {
  const unchanged = await runAudit(baselineRest(), [graphqlField('updateRepository')], 'read');
  assert.equal(unchanged.status, 0, unchanged.report);
  assert.match(unchanged.report, /Route permissions \| 1 \| 1 \| 0 \| 0 \| 0/);

  const changed = await runAudit(baselineRest(), [graphqlField('updateRepository')], 'write');
  assert.equal(changed.status, 1, changed.report);
  assert.match(changed.report, /Route permissions \| 1 \| 1 \| 0 \| 0 \| 1/);
  assert.match(changed.report, /GET \/repos\/\{owner\}\/\{repo\}/);
});

test('reports only through stdout and rejects caller-controlled output paths', async () => {
  const directory = await mkdtemp(resolve(tmpdir(), 'octoform-api-drift-output-'));
  try {
    const reportPath = resolve(directory, 'report.md');
    const execution = spawnSync(process.execPath, [script, '--report', reportPath], {
      encoding: 'utf8',
    });
    assert.notEqual(execution.status, 0);
    assert.match(execution.stderr, /Unknown option '--report'/);
    await assert.rejects(access(reportPath));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a report with many differences lists every one', async () => {
  const names = Array.from({ length: 120 }, (_unused, index) => `mutation${index}`);
  const result = await runAudit(baselineRest(), [
    graphqlField('updateRepository'),
    ...names.map(graphqlField),
  ]);
  assert.equal(result.status, 1, result.stderr);
  for (const name of names) assert.ok(result.report.includes(`- \`${name}\``), name);
  assert.doesNotMatch(result.report, /and \d+ more/);
});

test('a report that fits an issue is carried whole', async () => {
  const body = await issueBody('# Drift\n\n- one\n');
  assert.match(body, /requires maintainer review/);
  assert.match(body, /\(https:\/\/example\.test\/run\)/);
  assert.ok(body.includes('# Drift\n\n- one\n'));
  assert.doesNotMatch(body, /is cut/);
});

test('a longer report is cut under the limit of an issue and says where the rest is', async () => {
  const lines = Array.from({ length: 4000 }, (_unused, index) => `- change number ${index}`);
  const body = await issueBody(['| summary |', ...lines].join('\n'));
  assert.ok(body.length <= 65_536, String(body.length));
  assert.ok(body.length > 55_000, 'as much as fits is kept');
  assert.match(body, /This report is cut/);
  assert.match(
    body,
    /`drift-report` artifact of \[the workflow run\]\(https:\/\/example\.test\/run\)/,
  );
  assert.match(body, /\| summary \|/);
  const kept = body.split('\n').filter((line) => line.startsWith('- change number '));
  assert.deepEqual(kept, lines.slice(0, kept.length), 'only whole lines are kept');
  assert.match(body, new RegExp(`_${lines.length - kept.length} more lines are in`));
});

test('an issue is still written when there is no report', async () => {
  assert.match(await issueBody(undefined), /did not produce a report/);
});

async function issueBody(report: string | undefined): Promise<string> {
  const directory = await mkdtemp(resolve(tmpdir(), 'octoform-api-drift-issue-'));
  try {
    const path = resolve(directory, 'report.md');
    if (report !== undefined) await writeFile(path, report);
    const execution = spawnSync(
      process.execPath,
      [
        resolve(process.cwd(), 'scripts/github-api-drift-issue.mjs'),
        path,
        '--artifact',
        'drift-report',
        '--run-url',
        'https://example.test/run',
      ],
      { encoding: 'utf8' },
    );
    assert.equal(execution.status, 0, execution.stderr);
    return execution.stdout;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function runAudit(
  currentRest: RestDescription,
  graphql: GraphqlField[],
  currentAccess?: string,
) {
  const directory = await mkdtemp(resolve(tmpdir(), 'octoform-api-drift-'));
  try {
    const baselinePath = resolve(directory, 'baseline.json');
    const currentPath = resolve(directory, 'current.json');
    const graphqlPath = resolve(directory, 'graphql.json');
    const configPath = resolve(directory, 'config.json');
    const baseline = Buffer.from(JSON.stringify(baselineRest()));
    await writeFile(baselinePath, baseline);
    await writeFile(currentPath, JSON.stringify(currentRest));
    await writeFile(graphqlPath, JSON.stringify(graphql));
    const permissionsPath = resolve(directory, 'permissions.json');
    const currentPermissionsPath = resolve(directory, 'permissions-current.json');
    const permissions = Buffer.from(JSON.stringify(permissionData('read')));
    await writeFile(permissionsPath, permissions);
    await writeFile(
      currentPermissionsPath,
      JSON.stringify(permissionData(currentAccess ?? 'read')),
    );
    await writeFile(
      configPath,
      JSON.stringify({
        ...(currentAccess
          ? {
              permissionSource: {
                url: permissionsPath,
                driftUrl: currentPermissionsPath,
                sha256: createHash('sha256').update(permissions).digest('hex'),
              },
            }
          : {}),
        rest: {
          implementedRoutes: { repository: ['GET /repos/{owner}/{repo}'] },
          source: {
            apiVersion: '2026-03-10',
            url: baselinePath,
            driftUrl: currentPath,
            sha256: createHash('sha256').update(baseline).digest('hex'),
          },
          scopePrefixes: ['/repos/{owner}/{repo}'],
        },
        graphql: {
          endpoint: 'https://api.github.com/graphql',
          mutations: [{ name: 'updateRepository', deprecated: false, deprecationReason: null }],
        },
      }),
    );
    const execution = spawnSync(
      process.execPath,
      [
        script,
        '--config',
        configPath,
        '--rest-current',
        currentPath,
        '--graphql-current',
        graphqlPath,
      ],
      { encoding: 'utf8' },
    );
    return {
      status: execution.status,
      stderr: execution.stderr,
      report: execution.stdout,
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function baselineRest(): RestDescription {
  return {
    paths: {
      '/repos/{owner}/{repo}': {
        get: {
          operationId: 'repos/get',
          responses: {
            '200': {
              description: 'Repository',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Repository' } },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        Repository: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'integer' } },
        },
      },
    },
  };
}

function permissionData(access: string) {
  return {
    metadata: {
      permissions: [{ verb: 'get', requestPath: '/repos/{owner}/{repo}', access }],
    },
  };
}

function graphqlField(name: string): GraphqlField {
  return { name, isDeprecated: false, deprecationReason: null };
}

interface GraphqlField {
  name: string;
  isDeprecated: boolean;
  deprecationReason: string | null;
}

interface RestOperation {
  operationId: string;
  responses: Record<string, unknown>;
}

interface RestDescription {
  paths: Record<string, { get: RestOperation; post?: RestOperation }>;
  components: {
    schemas: {
      Repository: {
        type: string;
        required: string[];
        properties: { id: { type: string } };
      };
    };
  };
}
