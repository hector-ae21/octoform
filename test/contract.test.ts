/**
 * The public contract recorded for 1.0 is kept by what the repository generates
 * now. An addition passes; a removal or an incompatible change fails, unless
 * `accepted.json` names it with a reason.
 *
 * The recorded files, `accepted.json` apart, are written only when
 * `UPDATE_CONTRACT=1` is set outside CI.
 */

import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BLOCKED_CODES, ERROR_CODES, WARNING_CODES } from '../src/cli-contract.js';
import type { CliContract } from '../src/types/cli.js';
import { compareApi, recordApi } from './support/contract-api.js';
import { compareCli, compareCodes, recordCli } from './support/contract-cli.js';
import { compareSchemas, schemaDifferences, withoutKeywords } from './support/contract-schema.js';
import type {
  AcceptedChange,
  ContractFinding,
  RecordedCli,
  RecordedCodes,
  RecordedExport,
  Schema,
} from './support/types.js';

const ROOT = fileURLToPath(new URL('../../test/fixtures/contract/1.0/', import.meta.url));
const UPDATE = process.env.UPDATE_CONTRACT === '1' && !process.env.CI;

const json = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const reference = <T>(name: string): T => json<T>(join('reference', name));

/** The recorded form of what is generated now, written first when recording. */
function held<T>(name: string, now: T): { recorded: T; current: T } {
  if (UPDATE) {
    mkdirSync(ROOT, { recursive: true });
    writeFileSync(join(ROOT, name), `${JSON.stringify(now, null, 2)}\n`, 'utf8');
  }
  return { recorded: json<T>(join(ROOT, name)), current: now };
}

const codes: RecordedCodes = {
  ERROR_CODES: Object.keys(ERROR_CODES).sort(),
  BLOCKED_CODES: Object.keys(BLOCKED_CODES).sort(),
  WARNING_CODES: Object.keys(WARNING_CODES).sort(),
};

const schema = (name: string, dropped: string[]): { recorded: Schema; current: Schema } =>
  held(name, withoutKeywords(reference(name), dropped) as Schema);

function schemaFindings(name: string, direction: 'writer' | 'reader'): ContractFinding[] {
  const { recorded, current } = schema(name, ['$id', 'description']);
  return compareSchemas(name, recorded, current, direction);
}

/** The plan schema may change in any way, as long as its version changes with it. */
function planFindings(recorded: Schema, current: Schema): ContractFinding[] {
  const version = (held: Schema): unknown =>
    (held.definitions as Record<string, Schema>).PlanArtifactSchemaVersion?.const;
  return version(recorded) === version(current)
    ? schemaDifferences('plan-artifact.schema.json', recorded, current)
    : [];
}

function unaccepted(
  findings: ContractFinding[],
  accepted: AcceptedChange[],
): { broken: string[]; unused: string[] } {
  const paths = new Set(accepted.map(({ path }) => path));
  return {
    broken: findings
      .filter(({ path }) => !paths.has(path))
      .map(({ path, message }) => `${path}: ${message}`),
    unused: [...paths].filter((path) => !findings.some((finding) => finding.path === path)),
  };
}

const contracts: Record<string, () => ContractFinding[]> = {
  configuration: () => schemaFindings('config.schema.json', 'writer'),
  'JSON output': () => schemaFindings('cli-output.schema.json', 'reader'),
  'saved plan': () => {
    const { recorded, current } = schema('plan-artifact.schema.json', ['$id']);
    return planFindings(recorded, current);
  },
  'command line': () => {
    const { recorded, current } = held<RecordedCli>(
      'cli.json',
      recordCli(reference<CliContract>('cli.json')),
    );
    return compareCli(recorded, current);
  },
  codes: () => {
    const { recorded, current } = held('codes.json', codes);
    return compareCodes(recorded, current);
  },
  library: () => {
    const { recorded, current } = held<RecordedExport[]>(
      'api.json',
      recordApi(reference('api.json'), codes),
    );
    return compareApi(recorded, current);
  },
};

describe('the contract recorded for 1.0', () => {
  const accepted = json<AcceptedChange[]>(join(ROOT, 'accepted.json'));
  const found = new Map<string, ContractFinding[]>();
  const findings = (name: string): ContractFinding[] => {
    const known = found.get(name) ?? contracts[name]!();
    found.set(name, known);
    return known;
  };

  for (const name of Object.keys(contracts)) {
    test(`the ${name} contract is kept`, () => {
      assert.deepEqual(unaccepted(findings(name), accepted).broken, []);
    });
  }

  test('every accepted change has a reason and is still reported', () => {
    for (const { path, reason } of accepted) assert.ok(reason?.trim(), `${path} gives no reason`);
    assert.deepEqual(unaccepted(Object.keys(contracts).flatMap(findings), accepted).unused, []);
  });

  test('an accepted entry hides its change, and one that matches nothing is reported', () => {
    const findings = [{ path: 'codes#ERROR_CODES.a', message: 'gone' }];
    const entry = { path: 'codes#ERROR_CODES.a', reason: 'meant' };
    assert.deepEqual(unaccepted(findings, [entry]), { broken: [], unused: [] });
    assert.deepEqual(unaccepted([], [entry]).unused, [entry.path]);
    assert.deepEqual(unaccepted(findings, []).broken, ['codes#ERROR_CODES.a: gone']);
  });
});

const paths = (findings: ContractFinding[]): string[] => findings.map(({ path }) => path).sort();

describe('the configuration rule', () => {
  const object = (properties: Schema, more: Schema = {}): Schema => ({
    type: 'object',
    properties,
    additionalProperties: false,
    ...more,
  });
  const before = object({
    name: { type: 'string' },
    mode: { enum: ['a', 'b'], type: 'string' },
    value: { type: ['string', 'boolean'] },
    count: { type: 'integer', minimum: 0, maximum: 10 },
    free: { type: 'object', additionalProperties: { type: 'string' } },
    open: { type: 'object' },
  });
  const changed = (properties: Schema, more: Schema = {}): string[] =>
    paths(
      compareSchemas(
        's',
        before,
        object({ ...(before.properties as Schema), ...properties }, more),
        'writer',
      ),
    );

  test('an addition passes', () => {
    assert.deepEqual(
      changed({
        extra: { type: 'string' },
        mode: { enum: ['a', 'b', 'c'], type: 'string' },
        name: { anyOf: [{ type: 'string' }, { type: 'number' }] },
        count: { type: 'number', minimum: 0 },
      }),
      [],
    );
  });

  const broken: Array<[string, Schema, string]> = [
    ['an enum value removed', { mode: { enum: ['a'], type: 'string' } }, 's#(root).mode="b"'],
    ['a type removed', { value: { type: 'string' } }, 's#(root).value'],
    ['a list of values introduced', { name: { enum: ['a'] } }, 's#(root).name'],
    [
      'a range tightened',
      { count: { type: 'integer', minimum: 1, maximum: 10 } },
      's#(root).count',
    ],
    ['additional properties closed', { open: object({}) }, 's#(root).open.*'],
  ];
  for (const [rule, properties, path] of broken) {
    test(`${rule} fails`, () => assert.deepEqual(changed(properties), [path]));
  }

  test('a key removed fails', () => {
    const { name: _name, ...rest } = before.properties as Schema;
    assert.deepEqual(paths(compareSchemas('s', before, object(rest), 'writer')), ['s#(root).name']);
  });

  test('a new required key fails', () => {
    assert.deepEqual(changed({}, { required: ['name'] }), ['s#(root).name']);
  });

  test('a keyword the comparison does not read fails', () => {
    assert.deepEqual(changed({ name: { type: 'string', pattern: 'x' } }), ['s#pattern']);
  });
});

describe('the JSON output rule', () => {
  const document = (command: string, properties: Schema, required: string[]): Schema => ({
    type: 'object',
    properties: { command: { type: 'string', const: command }, ...properties },
    required: ['command', ...required],
    additionalProperties: false,
  });
  const output = (
    properties: Schema = {},
    required: string[] = ['name'],
    others: Schema[] = [],
  ): Schema => ({
    anyOf: [
      document(
        'plan',
        {
          name: { type: 'string' },
          kind: { enum: ['x'], type: 'string' },
          code: { $ref: '#/definitions/ErrorCode' },
          ...properties,
        },
        required,
      ),
      ...others,
    ],
    definitions: { ErrorCode: { enum: ['a'], type: 'string' } },
  });
  const changed = (after: Schema, before = output()): string[] =>
    paths(compareSchemas('s', before, after, 'reader'));

  test('a new property, a new code and a new command pass', () => {
    const after = output({ extra: { type: 'string' } }, ['name'], [document('audit', {}, [])]);
    after.definitions = { ErrorCode: { enum: ['a', 'b'], type: 'string' } };
    assert.deepEqual(changed(after), []);
  });

  test('a property removed fails', () => {
    const after = output();
    delete ((after.anyOf as Schema[])[0]!.properties as Schema).kind;
    assert.deepEqual(changed(after), ['s#(root).kind']);
  });

  test('a required property made optional fails', () => {
    assert.deepEqual(changed(output({}, [])), ['s#(root).name']);
  });

  test('a type changed fails', () => {
    assert.deepEqual(changed(output({ name: { type: 'number' } })), ['s#(root).name']);
  });

  test('a type widened fails', () => {
    assert.deepEqual(changed(output({ name: { type: ['string', 'null'] } })), ['s#(root).name']);
    assert.deepEqual(changed(output({ kind: { enum: ['x', 'y'], type: 'string' } })), [
      's#(root).kind="y"',
    ]);
  });

  test('a document removed fails', () => {
    const before = output({}, ['name'], [document('audit', {}, [])]);
    assert.deepEqual(changed(output(), before), ['s#(root).command="audit"']);
  });
});

describe('the saved plan rule', () => {
  const plan = (version: number, type: string): Schema => ({
    definitions: { PlanArtifactSchemaVersion: { const: version }, Change: { type } },
  });

  test('any change fails while the schema version stays', () => {
    assert.deepEqual(paths(planFindings(plan(1, 'object'), plan(1, 'string'))), [
      'plan-artifact.schema.json#definitions.Change.type',
    ]);
  });

  test('a change with a new schema version passes', () => {
    assert.deepEqual(planFindings(plan(1, 'object'), plan(2, 'string')), []);
  });
});

describe('the command line rule', () => {
  const cli = (): CliContract => ({
    schemaVersion: 1,
    executable: 'octoform',
    summary: '',
    commands: [
      {
        path: ['apply'],
        usage: 'octoform apply [--yes] [--format <text|json>]',
        summary: '',
        mode: 'read-only',
        options: ['yes', 'format'],
        choices: { format: { values: ['text', 'json'], default: 'text' } },
        classicScopes: ['repo'],
      },
    ],
    options: [
      { id: 'yes', syntax: '--yes, -y', description: '' },
      { id: 'format', syntax: '--format <text|json>', description: '', default: 'text' },
    ],
    credentials: [],
    exitCodes: [{ code: 1, meaning: 'drift' }],
    errorCodes: [],
    notes: [],
  });
  const changed = (change: (held: CliContract) => void): string[] => {
    const after = cli();
    change(after);
    return paths(compareCli(recordCli(cli()), recordCli(after)));
  };

  test('a new command, option and accepted value pass', () => {
    assert.deepEqual(
      changed((held) => {
        held.commands.push({ ...held.commands[0]!, path: ['plan'] });
        held.commands[0]!.options.push('out');
        held.commands[0]!.usage += ' [--out <path>]';
        held.options.push({ id: 'out', syntax: '--out <path>', description: '' });
        held.options[1]!.syntax = '--format <text|json|yaml>';
      }),
      [],
    );
  });

  const broken: Array<[string, (held: CliContract) => void, string[]]> = [
    ['a command removed', (held) => held.commands.pop(), ['cli.json#commands.apply']],
    [
      'an option removed',
      (held) => held.commands[0]!.options.pop(),
      ['cli.json#commands.apply.options.format'],
    ],
    [
      'an alias removed',
      (held) => (held.options[0]!.syntax = '--yes'),
      ['cli.json#options.yes.names.-y'],
    ],
    [
      'an accepted value removed',
      (held) => (held.options[1]!.syntax = '--format <text|yaml>'),
      ['cli.json#options.format.values.json'],
    ],
    [
      'an accepted value of one command removed',
      (held) => (held.commands[0]!.choices!.format!.values = ['text']),
      ['cli.json#commands.apply.choices.format.values.json'],
    ],
    [
      'a default of one command changed',
      (held) => (held.commands[0]!.choices!.format!.default = 'json'),
      ['cli.json#commands.apply.choices.format.default'],
    ],
    [
      'the values of one command no longer listed',
      (held) => (held.commands[0]!.choices = {}),
      ['cli.json#commands.apply.choices.format'],
    ],
    [
      'a listed value removed beside its syntax',
      (held) => (held.options[1]!.values = ['text']),
      ['cli.json#options.format.values.json'],
    ],
    [
      'an option that starts to take a value',
      (held) => (held.options[0]!.syntax = '--yes, -y <answer>'),
      ['cli.json#options.yes.takesValue'],
    ],
    [
      'an option that stops taking a value',
      (held) => (held.options[1]!.syntax = '--format'),
      ['cli.json#options.format.takesValue'],
    ],
    [
      'a default changed',
      (held) => (held.options[1]!.default = 'json'),
      ['cli.json#options.format.default'],
    ],
    [
      'an exit class with another meaning',
      (held) => (held.exitCodes[0]!.meaning = 'failed'),
      ['cli.json#exitCodes.1'],
    ],
    [
      'a newly required argument',
      (held) => (held.commands[0]!.usage = 'octoform apply --format <text|json> [--yes]'),
      ['cli.json#commands.apply.required.--format'],
    ],
    [
      'a newly required companion',
      (held) => (held.commands[0]!.requires = { yes: 'format' }),
      ['cli.json#commands.apply.requires.yes'],
    ],
    [
      'a new scope',
      (held) => held.commands[0]!.classicScopes.push('admin:org'),
      ['cli.json#commands.apply.classicScopes.admin:org'],
    ],
    [
      'a command that starts to write',
      (held) => (held.commands[0]!.mode = 'confirmed-write'),
      ['cli.json#commands.apply.mode'],
    ],
  ];
  for (const [rule, change, expected] of broken) {
    test(`${rule} fails`, () => assert.deepEqual(changed(change), expected));
  }
});

describe('the code rule', () => {
  test('a code removed fails and a code added passes', () => {
    assert.deepEqual(paths(compareCodes({ L: ['a', 'b'] }, { L: ['a', 'c'] })), ['codes#L.b']);
  });
});

describe('the library rule', () => {
  const call = (
    parameters: Array<[string, string, boolean?]>,
    returns = 'void',
  ): RecordedExport => ({
    name: 'f',
    kind: 'function',
    signature: {
      calls: [
        {
          parameters: parameters.map(([name, type, optional = false]) => ({
            name,
            type,
            optional,
          })),
          returns,
        },
      ],
    },
  });
  const shape = (...members: Array<[string, string, boolean?]>): RecordedExport => ({
    name: 'T',
    kind: 'interface',
    signature: {
      members: members.map(([name, type, optional = false]) => ({ name, type, optional })),
    },
  });
  const changed = (before: RecordedExport, after?: RecordedExport): string[] =>
    paths(compareApi([before], after ? [after] : []));
  const two = call([
    ['a', 'string'],
    ['b', 'number'],
  ]);

  test('an optional parameter, an optional member and a new export pass', () => {
    assert.deepEqual(
      changed(
        two,
        call([
          ['a', 'string'],
          ['b', 'number'],
          ['c', 'string', true],
        ]),
      ),
      [],
    );
    assert.deepEqual(changed(shape(['a', 'x']), shape(['a', 'x'], ['b', 'x', true])), []);
    assert.deepEqual(paths(compareApi([], [two])), []);
  });

  const broken: Array<[string, RecordedExport, RecordedExport | undefined, string[]]> = [
    ['an export removed', two, undefined, ['api.json#f']],
    ['another kind', two, { ...two, kind: 'variable' }, ['api.json#f']],
    ['a parameter removed', two, call([['a', 'string']]), ['api.json#f(b)']],
    [
      'parameters reordered',
      two,
      call([
        ['b', 'number'],
        ['a', 'string'],
      ]),
      ['api.json#f(a)', 'api.json#f(b)'],
    ],
    [
      'a parameter retyped',
      two,
      call([
        ['a', 'string'],
        ['b', 'string'],
      ]),
      ['api.json#f(b)'],
    ],
    [
      'a required parameter added',
      two,
      call([
        ['a', 'string'],
        ['b', 'number'],
        ['c', 'string'],
      ]),
      ['api.json#f(c)'],
    ],
    [
      'a return type changed',
      two,
      call(
        [
          ['a', 'string'],
          ['b', 'number'],
        ],
        'string',
      ),
      ['api.json#f:returns'],
    ],
    ['a member removed', shape(['a', 'x']), shape(), ['api.json#T.a']],
    ['a member retyped', shape(['a', 'x']), shape(['a', 'y']), ['api.json#T.a']],
    ['a member made optional', shape(['a', 'x']), shape(['a', 'x', true]), ['api.json#T.a']],
    ['a member made required', shape(['a', 'x', true]), shape(['a', 'x']), ['api.json#T.a']],
    ['a new required member', shape(['a', 'x']), shape(['a', 'x'], ['b', 'x']), ['api.json#T.b']],
  ];
  for (const [rule, before, after, expected] of broken) {
    test(`${rule} fails`, () => assert.deepEqual(changed(before, after), expected));
  }

  test('the record keeps names, kinds and signatures, and names a list of codes', () => {
    const literal = (value: string): object => ({ type: 'literal', value });
    const record = recordApi(
      {
        children: [
          {
            id: 7,
            name: 'f',
            kind: 64,
            signatures: [
              {
                comment: {},
                parameters: [
                  { name: 'code', type: { type: 'union', types: [literal('b'), literal('a')] } },
                ],
                type: { type: 'intrinsic', name: 'void' },
              },
            ],
          },
        ],
      },
      { ERROR_CODES: ['a', 'b'] },
    );
    assert.deepEqual(
      record,
      [call([['code', 'ErrorCode']])].map((held) => ({ ...held })),
    );
  });
});
