import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixture } from './support/cli-harness.js';
import type { Fixture } from './support/cli-harness.js';
import {
  APPLICABILITY,
  describeNotApplicable,
  notApplicable,
} from '../src/config/applicability.js';
import type { OwnerScope } from '../src/types/index.js';

const scope = (over: Partial<OwnerScope> = {}): OwnerScope => ({ owner: 'account', ...over });

test('a scope that declares nothing owner-specific has nothing to report', () => {
  assert.deepEqual(notApplicable(scope(), 'user'), []);
  assert.deepEqual(notApplicable(scope(), 'org'), []);
});

test('an organisation-only declaration is reported for a personal account', () => {
  const findings = notApplicable(scope({ classify: { property: 'kind' } }), 'user');

  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.owner, 'account');
  assert.equal(findings[0]?.path, 'classify.property');
  assert.match(findings[0]?.reason ?? '', /organization-only/);
});

test('the same declaration is fine for an organisation', () => {
  assert.deepEqual(notApplicable(scope({ classify: { property: 'kind' } }), 'org'), []);
});

test('a declaration that is present but empty is not treated as declared', () => {
  assert.deepEqual(notApplicable(scope({ classify: { rules: [] } }), 'user'), []);
});

test('every registered path names the owner kinds it applies to', () => {
  assert.ok(APPLICABILITY.length > 0);
  for (const entry of APPLICABILITY) {
    assert.ok(entry.appliesTo.length > 0, entry.path);
    assert.ok(
      entry.appliesTo.length < 2,
      `${entry.path} applies everywhere, so it does not belong`,
    );
    assert.ok(entry.reason.length > 0, entry.path);
  }
});

test('a finding is phrased as a sentence naming owner, path and fallback', () => {
  const [finding] = notApplicable(scope({ classify: { property: 'kind' } }), 'user');
  assert.ok(finding);

  const sentence = describeNotApplicable(finding, 'user');
  assert.match(sentence, /"account" is a personal account/);
  assert.match(sentence, /"classify.property" does not apply/);
});

const personal = `version: 1
owners:
  account:
    defaults: { features: { wiki: false } }
    classify: { property: kind }
`;

const onPersonalAccount = (): Fixture =>
  fixture(personal, {
    account: {
      id: 21,
      kind: 'user',
      settings: {},
      repos: { alpha: { settings: { has_wiki: true }, properties: {}, rulesets: [] } },
      properties: {},
      rulesets: [],
      teams: {},
      roles: [],
    },
  });

interface Document {
  error?: { code: string };
  owners?: Array<{ warnings?: Array<{ code: string; message: string }> }>;
}

test('--strict refuses a declaration that does not apply to the account with exit 2 and config.not-applicable, and writes nothing', async () => {
  const run = await onPersonalAccount().run(['apply', '--strict', '--yes', '--format', 'json']);

  assert.equal(run.status, 2, run.stdout + run.stderr);
  assert.equal((JSON.parse(run.stdout) as Document).error?.code, 'config.not-applicable');
  assert.deepEqual(run.writes, []);
});

test('without --strict a declaration that does not apply to the account is only a warning', async () => {
  const run = await onPersonalAccount().run(['apply', '--yes', '--format', 'json']);

  assert.equal(run.status, 0, run.stdout + run.stderr);
  const document = JSON.parse(run.stdout) as Document;
  assert.equal(document.error, undefined);
  assert.deepEqual(
    document.owners?.[0]?.warnings?.map((warning) => warning.code),
    ['config.not-applicable'],
  );
  assert.deepEqual(
    run.writes.map((request) => `${request.method} ${request.path}`),
    ['PATCH /repos/account/alpha'],
  );
});
