/** What an author of a configuration or of a saved plan could try with secrets and webhooks. */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { Octokit } from '@octokit/rest';
import { loadConfig } from '../src/config/resolve.js';
import { describeError } from '../src/resources/outcomes.js';
import { planWebhooks } from '../src/resources/webhooks/plan.js';
import { register } from '../src/secrets/redaction.js';
import { fixture } from './support/cli-harness.js';
import type { Fixture } from './support/cli-harness.js';
import type { ExistingWebhook, WebhookPolicy } from '../src/types/index.js';

const load = (yaml: string): unknown => {
  const file = join(mkdtempSync(join(tmpdir(), 'octoform-')), 'octoform.yml');
  writeFileSync(file, yaml, 'utf8');
  return loadConfig(file);
};

describe('a variable without the prefix', () => {
  const places: Array<[string, (secret: string) => string]> = [];
  const hook = (secret: string): string =>
    `webhooks: [{ url: "https://a.example.com/", events: [push], secret: ${secret} }]`;
  const inRepositories: Array<[string, (secret: string) => string]> = [
    ['an Actions secret', (secret) => `actions: { secrets: { T: ${secret} } }`],
    ['a Dependabot secret', (secret) => `dependabot: { secrets: { T: ${secret} } }`],
    ['an environment secret', (secret) => `environments: [{ name: e, secrets: { T: ${secret} } }]`],
    ['a webhook', hook],
  ];
  for (const [what, entry] of inRepositories) {
    for (const [layer, wrap] of [
      ['defaults', (body: string) => `defaults: { ${body} }`],
      ['a type', (body: string) => `types: { t: { ${body} } }`],
      ['a repository', (body: string) => `repos: { r: { ${body} } }`],
    ] as const) {
      places.push([`${what} of ${layer}`, (secret) => wrap(entry(secret))]);
    }
  }
  const shared = (secret: string): string => secret.replace(' }', ', visibility: all }');
  places.push(
    [
      'an organization Actions secret',
      (secret) => `organization: { actions: { secrets: { T: ${shared(secret)} } } }`,
    ],
    [
      'an organization Dependabot secret',
      (secret) => `organization: { dependabot: { secrets: { T: ${shared(secret)} } } }`,
    ],
    ['an organization webhook', (secret) => `organization: { ${hook(secret)} }`],
  );

  for (const [where, body] of places) {
    test(`is refused at load in ${where}, without being repeated`, () => {
      for (const name of ['GITHUB_TOKEN', 'octoform_secret_low', 'OCTOFORM_SECRET_']) {
        const yaml = `version: 1\nowners: { acme: { ${body(`{ from_env: ${name} }`)} } }\n`;
        assert.throws(
          () => load(yaml),
          (error: Error) =>
            /OCTOFORM_SECRET_/.test(error.message) &&
            (name === 'OCTOFORM_SECRET_' || !error.message.includes(name)),
          yaml,
        );
      }
    });
  }
});

const repository = { settings: {}, properties: {}, rulesets: [] };

function account(config: string): Fixture {
  const environments = [
    { name: 'production', reviewers: [] },
    { name: 'staging', reviewers: [] },
  ];
  return fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { thing: { ...repository, environments }, other: { ...repository, environments } },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });
}

interface SavedChange {
  id: string;
  repo: string;
  key: string;
  valueFrom: string;
  payload: { on?: string; secret?: unknown; name?: string };
}

describe('a saved plan edited by hand', () => {
  const config =
    'version: 1\nowners: { acme: { repos: { thing: { environments: [{ name: production, secrets: { TOKEN: { from_env: OCTOFORM_SECRET_ONE } } }] } } } }\n';
  const env = { OCTOFORM_SECRET_ONE: 'the-value-of-one' };
  const moves: Array<[string, (text: string) => string]> = [
    ['to another repository', (text) => text.replaceAll('thing', 'other')],
    ['to another environment', (text) => text.replaceAll('production', 'staging')],
    ['to another name', (text) => text.replaceAll('TOKEN', 'ELSEWHERE')],
    ['to another variable', (text) => text.replaceAll('OCTOFORM_SECRET_ONE', 'GITHUB_TOKEN')],
  ];

  for (const [how, move] of moves) {
    test(`sends nothing when a secret is moved ${how}`, async () => {
      const github = account(config);
      await github.run(['plan', '--out', 'plan.json'], '', { env });
      const file = join(github.dir, 'plan.json');
      const saved = JSON.parse(readFileSync(file, 'utf8')) as {
        owners: Array<{ changes: SavedChange[] }>;
      };
      for (const owner of saved.owners) {
        owner.changes = owner.changes.map(
          (change) => JSON.parse(move(JSON.stringify(change))) as SavedChange,
        );
      }
      writeFileSync(file, JSON.stringify(saved), 'utf8');

      const result = await github.run(['apply', '--plan', 'plan.json', '--yes'], '', { env });

      assert.notEqual(result.status, 0, result.stdout + result.stderr);
      assert.deepEqual(result.writes, []);
    });
  }
});

describe('a secret value inside what GitHub says about an error', () => {
  const VALUE = 'leaked-"value"-\\-4242';
  register(VALUE);
  const quoted = JSON.stringify(VALUE).slice(1, -1);
  const bodies: Array<[string, string, string]> = [
    ['the message', 'application/json', JSON.stringify({ message: VALUE })],
    [
      'a listed error',
      'application/json',
      JSON.stringify({ message: 'no', errors: [{ message: VALUE }] }),
    ],
    [
      'the value of a field',
      'application/json',
      JSON.stringify({ message: 'no', errors: [{ field: 'f', code: 'invalid', value: VALUE }] }),
    ],
    ['a listed text', 'application/json', JSON.stringify({ message: 'no', errors: [VALUE] })],
    [
      'the documentation address',
      'application/json',
      JSON.stringify({ message: 'no', documentation_url: VALUE }),
    ],
    ['a body without a message', 'application/json', JSON.stringify({ detail: VALUE })],
    ['a text body', 'text/plain', VALUE],
  ];

  for (const [where, type, body] of bodies) {
    test(`is removed from ${where}`, async () => {
      for (const status of [400, 403, 404, 409, 422, 502]) {
        const octokit = new Octokit({
          log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
          request: {
            fetch: async () => new Response(body, { status, headers: { 'content-type': type } }),
          },
        });
        const error = await octokit.request('GET /user').then(
          () => assert.fail('answered'),
          (thrown: unknown) => thrown,
        );
        const shown = describeError(error);
        assert.ok(!shown.includes(VALUE) && !shown.includes(quoted), shown);
      }
    });
  }
});

describe('a webhook that does not deliver over https', () => {
  const url = 'HTTP://plain.example.com/';
  const stored: ExistingWebhook = {
    id: 1,
    url: 'http://plain.example.com/',
    events: ['push'],
    active: true,
    content_type: 'form',
    insecure_ssl: false,
    has_secret: true,
    updated_at: '2019-01-01T00:00:00Z',
  };
  const secret = { from_env: 'OCTOFORM_SECRET_ONE' };
  const cases: Array<[string, Partial<WebhookPolicy>, ExistingWebhook[]]> = [
    ['is created', { events: ['push'] }, []],
    ['gets other events', { events: ['release'] }, [stored]],
    ['is turned off', { active: false }, [stored]],
    ['changes its content type', { content_type: 'json' }, [stored]],
    ['stops verifying', { insecure_ssl: true }, [stored]],
    ['gets a secret', { secret }, [{ ...stored, has_secret: false }]],
    ['has its secret rotated', { secret: { ...secret, updated_since: '2030-01-01' } }, [stored]],
    ['loses its secret', { secret: { mode: 'absent' } }, [stored]],
    [
      'is moved there',
      { rename_from: ['https://old.example.com/'] },
      [{ ...stored, url: 'https://old.example.com/' }],
    ],
  ];

  for (const [what, wanted, hooks] of cases) {
    test(`is warned about when it ${what}`, () => {
      const changes = planWebhooks([{ url, ...wanted }], hooks, 'webhooks.');
      assert.ok(changes.length > 0);
      for (const change of changes) {
        assert.equal(change.warningCode, 'webhook.plain-http', change.key);
      }
    });
  }
});
