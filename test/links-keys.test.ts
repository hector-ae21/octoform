/** Declaring, planning and applying the autolinks and deploy keys of a repository. */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { loadConfig } from '../src/config/resolve.js';
import { fixture } from './support/cli-harness.js';
import type { CliRun, Fixture } from './support/cli-harness.js';
import { publicKeyLine } from './support/public-keys.js';
import type { FakeRepository, FakeState } from './support/fake-github.js';

const ONE = publicKeyLine('ssh-ed25519', 1);
const TWO = publicKeyLine('ssh-rsa', 2);
const AUTOLINKS = '/repos/acme/thing/autolinks';
const KEYS = '/repos/acme/thing/keys';
const URL_ONE = 'https://tickets.example.com/browse/TICKET-<num>';

const fingerprintOf = (line: string): string =>
  `SHA256:${createHash('sha256')
    .update(Buffer.from(line.split(' ')[1] ?? '', 'base64'))
    .digest('base64')
    .replace(/=+$/, '')}`;

const policy = (body: string): string =>
  `version: 1\nowners:\n  acme:\n    repos:\n      thing: ${body}\n`;

const links = (entries: string): string => policy(`{ autolinks: ${entries} }`);
const keys = (entries: string): string => policy(`{ deploy_keys: ${entries} }`);

const autolink = (over: Record<string, unknown> = {}, id = 7) => ({
  id,
  key_prefix: 'TICKET-',
  url_template: URL_ONE,
  is_alphanumeric: true,
  ...over,
});

const deployKey = (over: Record<string, unknown> = {}, id = 9) => ({
  id,
  title: 'Build server',
  key: ONE,
  read_only: true,
  ...over,
});

function account(config: string, repo: Partial<FakeRepository> = {}): Fixture {
  return fixture(config, {
    acme: {
      id: 11,
      kind: 'org',
      settings: {},
      repos: { thing: { settings: {}, properties: {}, rulesets: [], ...repo } },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });
}

const run = (github: Fixture, args: string[]): Promise<CliRun> => github.run(args, '', { env: {} });

const repository = (state: FakeState): FakeRepository | undefined => state.owners.acme?.repos.thing;

const written = (result: CliRun): string[] =>
  result.writes.map((request) => `${request.method} ${request.path}`);

interface Listed {
  key: string;
  from: unknown;
  to: unknown;
  operation: string;
  risk: string;
  blockedCode?: string;
  warningCode?: string;
  outcome?: string;
  error?: string;
}

interface Document {
  changes: Listed[];
  blocked: Listed[];
  outcomes: Listed[];
}

function documentOf(result: CliRun): Document {
  const { owners } = JSON.parse(result.stdout) as {
    owners: Array<{ result: Partial<Document> }>;
  };
  const held = owners[0]?.result ?? {};
  return {
    changes: held.changes ?? [],
    blocked: held.blocked ?? [],
    outcomes: held.outcomes ?? [],
  };
}

const planned = async (github: Fixture): Promise<Document> =>
  documentOf(await run(github, ['plan', '--format', 'json']));

const apply = (github: Fixture, ...more: string[]): Promise<CliRun> =>
  run(github, ['apply', '--yes', '--allow-destructive', ...more]);

async function applied(github: Fixture): Promise<CliRun> {
  const result = await apply(github);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
}

async function converged(github: Fixture): Promise<void> {
  const { changes, blocked } = await planned(github);
  assert.deepEqual([changes, blocked], [[], []]);
}

const shown = ({ operation, risk, from, to, warningCode }: Listed): unknown[] => [
  operation,
  risk,
  from,
  to,
  warningCode,
];

describe('autolinks', () => {
  test('are created, and GitHub fills in the flag left out', async () => {
    const github = account(links(`[{ prefix: TICKET-, url: "${URL_ONE}" }]`));

    const [change] = (await planned(github)).changes;
    assert.equal(change?.key, 'autolinks.TICKET-');
    assert.deepEqual(shown(change), [
      'create',
      'normal',
      null,
      `${URL_ONE}, alphanumeric`,
      undefined,
    ]);

    const result = await applied(github);

    assert.deepEqual(
      result.writes.map((request) => request.body),
      [{ key_prefix: 'TICKET-', url_template: URL_ONE }],
    );
    await converged(github);
  });

  test('leave a stored flag alone when none is declared', async () => {
    const github = account(links(`[{ prefix: TICKET-, url: "${URL_ONE}" }]`), {
      autolinks: [autolink({ is_alphanumeric: false })],
    });

    await converged(github);
  });

  test('keep a stored flag when the URL changes', async () => {
    const github = account(links(`[{ prefix: TICKET-, url: "${URL_ONE}" }]`), {
      autolinks: [autolink({ is_alphanumeric: false, url_template: 'https://old/<num>' })],
    });

    const result = await applied(github);

    assert.deepEqual(written(result), [`DELETE ${AUTOLINKS}/7`, `POST ${AUTOLINKS}`]);
    assert.equal(repository(github.state())?.autolinks?.[0]?.is_alphanumeric, false);
    await converged(github);
  });

  test('are the same entry whatever the case of the prefix', async () => {
    const github = account(links(`[{ prefix: ticket-, url: "${URL_ONE}" }]`), {
      autolinks: [autolink()],
    });

    await converged(github);
  });

  test('are removed by their prefix in any case, and others are left alone', async () => {
    const other = autolink({ key_prefix: 'BUG-', url_template: 'https://private/<num>' }, 8);
    const github = account(links('[{ prefix: ticket-, mode: absent }]'), {
      autolinks: [autolink(), other],
    });

    const result = await run(github, ['plan', '--format', 'json']);
    assert.ok(!result.stdout.includes('private'), result.stdout);
    assert.deepEqual(documentOf(result).changes.map(shown), [
      ['delete', 'destructive', `${URL_ONE}, alphanumeric`, null, undefined],
    ]);

    assert.deepEqual(written(await applied(github)), [`DELETE ${AUTOLINKS}/7`]);
    assert.equal(repository(github.state())?.autolinks?.length, 1);
    await converged(github);
  });

  test('are removed first, then replaced, then created', async () => {
    const github = account(
      links(
        '[{ prefix: NEW-, url: "https://new/<num>" }, { prefix: TICKET-, url: "https://other/<num>" }, { prefix: OLD-, mode: absent }]',
      ),
      { autolinks: [autolink(), autolink({ key_prefix: 'OLD-' }, 8)] },
    );

    assert.deepEqual(written(await applied(github)), [
      `DELETE ${AUTOLINKS}/8`,
      `DELETE ${AUTOLINKS}/7`,
      `POST ${AUTOLINKS}`,
      `POST ${AUTOLINKS}`,
    ]);
    await converged(github);
  });
});

describe('deploy keys', () => {
  test('are created read-only, named by fingerprint', async () => {
    const github = account(keys(`[{ title: Build server, key: "${ONE} someone@host" }]`));

    const [change] = (await planned(github)).changes;
    assert.equal(change?.key, `deploy_keys.${fingerprintOf(ONE)}`);
    assert.deepEqual(shown(change), [
      'create',
      'sensitive',
      null,
      'Build server, read-only',
      undefined,
    ]);

    const result = await applied(github);

    assert.deepEqual(
      result.writes.map((request) => request.body),
      [{ title: 'Build server', key: `${ONE} someone@host`, read_only: true }],
    );
    await converged(github);
  });

  test('match whatever the comment, and whether or not they are enabled', async () => {
    const github = account(keys(`[{ title: Build server, key: "${ONE} another comment" }]`), {
      deployKeys: [deployKey({ enabled: false })],
    });

    await converged(github);
  });

  test('warn about a key that can write, and then about a replacement', async () => {
    const declared = (over: string): string =>
      keys(`[{ title: Build server, key: "${ONE}"${over} }]`);
    const cases: Array<[string, Record<string, unknown> | undefined, string | undefined]> = [
      [', read_only: false', undefined, 'deploy-key.writes'],
      [', read_only: false', {}, 'deploy-key.writes'],
      ['', { read_only: false }, 'deploy-key.replaced'],
      [', read_only: false', { read_only: false, title: 'Old' }, 'deploy-key.replaced'],
      ['', { title: 'Old' }, 'deploy-key.replaced'],
    ];

    for (const [over, held, code] of cases) {
      const github = account(declared(over), {
        deployKeys: held ? [deployKey(held)] : [],
      });
      const [change] = (await planned(github)).changes;
      assert.equal(change?.warningCode, code, `${over} ${JSON.stringify(held)}`);
    }
  });

  test('are removed by their key, and others are left alone', async () => {
    const github = account(keys(`[{ key: "${ONE}", mode: absent }]`), {
      deployKeys: [deployKey(), deployKey({ key: TWO, title: 'private-title' }, 10)],
    });

    const result = await run(github, ['plan', '--format', 'json']);
    assert.ok(!result.stdout.includes('private-title'), result.stdout);
    const [change] = documentOf(result).changes;
    assert.deepEqual([change?.operation, change?.risk], ['delete', 'destructive']);

    assert.deepEqual(written(await applied(github)), [`DELETE ${KEYS}/9`]);
    await converged(github);
  });
});

describe('replacing an entry', () => {
  const RENAMED = keys(`[{ title: New title, key: "${ONE}" }]`);
  const held = (over: Partial<FakeRepository> = {}): Fixture =>
    account(RENAMED, { deployKeys: [deployKey()], ...over });
  const titles = (github: Fixture): unknown[] =>
    (repository(github.state())?.deployKeys ?? []).map((entry) => entry.title);
  const failed = async (github: Fixture): Promise<[Listed | undefined, CliRun]> => {
    const result = await apply(github, '--format', 'json');
    assert.equal(result.status, 5, result.stdout + result.stderr);
    return [documentOf(result).outcomes[0], result];
  };

  test('removes it and creates it again', async () => {
    const github = held();

    assert.deepEqual(written(await applied(github)), [`DELETE ${KEYS}/9`, `POST ${KEYS}`]);
    assert.deepEqual(titles(github), ['New title']);
    await converged(github);
  });

  test('puts the previous one back when the new one is refused', async () => {
    const github = held({ refusedEntries: ['New title'] });

    const [outcome, result] = await failed(github);

    assert.equal(outcome?.outcome, 'failed');
    assert.match(outcome.error ?? '', /422.*already in use.*previous one is back/);
    assert.equal(result.writes.length, 3);
    assert.deepEqual(titles(github), ['Build server']);
  });

  test('says both reasons when the previous one cannot be put back', async () => {
    const github = held({ refusedEntries: ['New title', 'Build server'] });

    const [outcome] = await failed(github);

    assert.match(outcome?.error ?? '', /removed and could not be put back.*422.*422/);
    assert.deepEqual(titles(github), []);
  });

  test('sends nothing else when the removal fails', async () => {
    const github = held();
    github.edit((state) => {
      state.failures[`DELETE ${KEYS}/9`] = 500;
    });

    const [, result] = await failed(github);

    assert.deepEqual(written(result), [`DELETE ${KEYS}/9`]);
    assert.deepEqual(titles(github), ['Build server']);
  });

  test('counts an entry that is already gone as removed', async () => {
    const github = held();
    github.edit((state) => {
      state.failures[`DELETE ${KEYS}/9`] = 404;
      const thing = repository(state);
      if (thing) thing.refusedEntries = [];
    });

    const result = await apply(github);

    assert.ok(written(result).includes(`POST ${KEYS}`), result.stdout);
  });

  test('reads the list when the new one got no answer', async () => {
    const github = held({ unansweredEntries: ['New title'] });

    const result = await applied(github);

    assert.deepEqual(written(result), [`DELETE ${KEYS}/9`, `POST ${KEYS}`]);
    assert.deepEqual(titles(github), ['New title']);
  });

  test('restores the previous one when the unanswered request stored nothing', async () => {
    const github = held();
    github.edit((state) => {
      state.failures[`POST ${KEYS}`] = 0;
    });

    const [outcome, result] = await failed(github);

    assert.equal(result.writes.filter((request) => request.method === 'POST').length, 2);
    assert.match(outcome?.error ?? '', /removed and could not be put back/);
  });

  test('is applied from a saved plan', async () => {
    const github = held();
    await run(github, ['plan', '--out', 'plan.json']);

    const result = await run(github, [
      'apply',
      '--plan',
      'plan.json',
      '--yes',
      '--allow-destructive',
    ]);

    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(titles(github), ['New title']);
  });
});

describe('deploy keys an organization turned off', () => {
  const messages = async (github: Fixture): Promise<unknown[]> => {
    const result = await run(github, ['apply', '--yes', '--allow-destructive', '--format', 'json']);
    const { owners } = JSON.parse(result.stdout) as {
      owners: Array<{ result: { outcomes: Array<Record<string, unknown>> } }>;
    };
    return (owners[0]?.result.outcomes ?? []).map(({ outcome, blockedCode, error }) => [
      outcome,
      blockedCode,
      error,
    ]);
  };
  const refusal =
    'GitHub does not let this repository set it: 422: Deploy keys are disabled for this repository';

  test('block a new key', async () => {
    const github = account(keys(`[{ title: Build server, key: "${ONE}" }]`), {
      deployKeysDisabled: true,
    });

    const [[outcome, code, error] = []] = (await messages(github)) as string[][];

    assert.deepEqual([outcome, code], ['blocked', 'unsupported.enforced']);
    assert.ok(error?.startsWith(refusal), error);
  });

  test('say that the replaced key was removed, and do not try to put it back', async () => {
    const github = account(keys(`[{ title: New title, key: "${ONE}" }]`), {
      deployKeys: [deployKey()],
      deployKeysDisabled: true,
    });

    const [[outcome, code, error] = []] = (await messages(github)) as string[][];

    assert.deepEqual([outcome, code], ['blocked', 'unsupported.enforced']);
    assert.ok(error?.startsWith(refusal), error);
    assert.ok(error?.endsWith('The previous key was removed and cannot be put back'), error);
    assert.equal(github.state().requests.filter(({ method }) => method === 'POST').length, 1);
  });
});

describe('configuration', () => {
  const load = (body: string): unknown => {
    const file = join(mkdtempSync(join(tmpdir(), 'octoform-')), 'octoform.yml');
    writeFileSync(file, body);
    return loadConfig(file);
  };
  const refusal = (body: string): string => {
    try {
      load(body);
    } catch (error) {
      return (error as Error).message;
    }
    return assert.fail(`accepted ${body}`);
  };

  test('accepts every type of public key', () => {
    for (const type of [
      'ssh-ed25519',
      'ssh-rsa',
      'ecdsa-sha2-nistp256',
      'ecdsa-sha2-nistp384',
      'ecdsa-sha2-nistp521',
      'sk-ssh-ed25519@openssh.com',
      'sk-ecdsa-sha2-nistp256@openssh.com',
    ]) {
      load(keys(`[{ title: t, key: "${publicKeyLine(type, 3)}" }]`));
    }
  });

  test('refuses a key that is not one public key line, without repeating it', () => {
    const material = ONE.split(' ')[1] ?? '';
    for (const key of [
      'hidden-value',
      `ssh-dss ${material}`,
      `ssh-rsa ${material}`,
      `ssh-ed25519 ${material.slice(1)}`,
      'ssh-ed25519 hidden-value=',
      `ssh-ed25519 ${material}\\nssh-ed25519 ${material}`,
    ]) {
      const message = refusal(keys(`[{ title: t, key: "${key}" }]`));
      assert.match(message, /one line of an SSH public key/, key);
      assert.ok(!message.includes(material.slice(1)) && !message.includes('hidden-value'), message);
    }
  });

  test('says that a private key has to be replaced', () => {
    const message = refusal(
      keys('[{ title: t, key: "-----BEGIN OPENSSH PRIVATE KEY-----hidden-value" }]'),
    );

    assert.match(message, /private key.*replace it.*public key/);
    assert.ok(!message.includes('hidden-value'), message);
  });

  test('refuses what does not fit an entry', () => {
    const cases: Array<[string, RegExp]> = [
      [
        links(
          '[{ prefix: olt-, url: "https://a/<num>" }, { prefix: OLT-X, url: "https://b/<num>" }]',
        ),
        /"olt-" and "OLT-X", where one starts with the other/,
      ],
      [links('[{ prefix: A-, mode: absent }, { prefix: a-, mode: absent }]'), /one name to GitHub/],
      [links('[{ url: "https://a/<num>" }]'), /needs a "prefix"/],
      [links('[{ prefix: A- }]'), /"url" that holds <num>/],
      [links('[{ prefix: A-, url: "https://a/" }]'), /"url" that holds <num>/],
      [links('[{ prefix: A-, url: "ftp://a/<num>" }]'), /absolute http or https URL/],
      [links('[{ prefix: A-, url: "https://u:p@a/<num>" }]'), /without user information/],
      [links('[{ prefix: A-, mode: absent, url: "https://a/<num>" }]'), /only "prefix"/],
      [links('[{ prefix: A-, mode: absent, alphanumeric: false }]'), /only "prefix"/],
      [keys(`[{ key: "${ONE}" }]`), /needs a "title"/],
      [keys(`[{ key: "${ONE}", mode: absent, title: t }]`), /only "key"/],
      [keys(`[{ key: "${ONE}", mode: absent, read_only: true }]`), /only "key"/],
      [keys('[{ title: t }]'), /one line of an SSH public key/],
      [keys(`[{ key: "${ONE}", title: t, mode: hidden-value }]`), /not one of present, absent/],
      [keys(`[{ key: "${ONE}", title: t, hidden-value: 1 }]`), /a key other than/],
      [
        links('[{ prefix: A-, mode: absent }, { prefix: A-, mode: absent }]'),
        /twice|more than once|duplicate/i,
      ],
      [
        keys(`[{ title: a, key: "${ONE} x" }, { title: b, key: "${ONE} y" }]`),
        /twice|more than once|duplicate/i,
      ],
    ];

    for (const [body, expected] of cases) {
      const message = refusal(body);
      assert.match(message, expected, body);
      assert.ok(!message.includes('hidden-value') && !message.includes(ONE), message);
    }
  });
});
