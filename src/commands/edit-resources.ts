/**
 * The `edit` commands of teams, roles, access, properties and rulesets, as one
 * table: what each takes, and the edits of the configuration it stands for.
 */

import { DEFAULT_TEAM_ROLE, TEAM_ROLES } from '../cli-contract.js';
import { findCredentialShapedValue } from '../config/credential-scan.js';
import { parseEditKey } from '../config/edit/key.js';
import { isMapping, sameItem, valueAt } from '../config/edit/data.js';
import { hasControlCharacter } from '../config/identifier.js';
import { ConfigError, isManaged, resolvePolicy } from '../config/resolve.js';
import { entryNamed, sameName } from '../core/names.js';
import { external } from '../report/format.js';
import { isCleared } from '../resources/properties/comparison.js';
import { readTeamRole } from '../resources/teams/read.js';
import { holdsSecret } from '../secrets/redaction.js';
import type {
  EditCommand,
  EditCommandName,
  EditKey,
  EditOperation,
  EditOption,
  EditTranslation,
  KeyEdit,
  OwnerScope,
  PreparedEdit,
  ResourceInput,
  TeamPolicy,
} from '../types/index.js';

const invalid = (message: string): ConfigError => new ConfigError(message, 'usage.invalid-value');

/** A name typed on the command line that can stand in a key. */
function named(value: string | undefined, option: EditOption): string {
  const text = value ?? '';
  if (text === '' || text.startsWith('-') || hasControlCharacter(text) || text.includes(']')) {
    throw invalid(
      `--${option} has to be a name: not empty, without control characters or "]", and not starting with "-".`,
    );
  }
  return text;
}

const set = (key: EditKey, value: unknown): KeyEdit => ({ key, operation: { op: 'set', value } });
const add = (key: EditKey, value: string): KeyEdit => ({ key, operation: { op: 'add', value } });
const remove = (key: EditKey, value: string): KeyEdit => ({
  key,
  operation: { op: 'remove', value },
});
const unset: EditOperation = { op: 'unset' };

const refused = (message: string): { code: 'run.refused'; message: string } => ({
  code: 'run.refused',
  message,
});

/** Why a name is not taken out of a list that does not remove anybody. */
function notAuthoritative(who: string, list: string, key: string) {
  return {
    code: 'config.edit-ineffective' as const,
    message:
      `${list} is not authoritative, so "${external(who)}" would leave the file and keep the access. ` +
      `Set "${external(key)}" to true to have it taken away.`,
  };
}

function teamIn(scope: OwnerScope, slug: string): TeamPolicy | undefined {
  return entryNamed(scope.organization?.teams, slug)?.[1] ?? undefined;
}

const absentTeam = (slug: string): string =>
  `The configuration declares the team "${external(slug)}" with "mode: absent", which deletes it. ` +
  `To manage it again, run "octoform edit unset 'organization.teams[${external(slug)}].mode'".`;

/** The fields of a team the options give, in the order a file usually holds them. */
function teamFields({
  name,
  description,
  privacy,
  parent,
}: ResourceInput): Array<[string, string]> {
  const given: Array<[string, string | undefined]> = [
    ['name', name === undefined ? undefined : named(name, 'name')],
    ['description', description],
    ['privacy', privacy],
    ['parent', parent === undefined || parent === '' ? parent : named(parent, 'parent')],
  ];
  return given.filter((field): field is [string, string] => field[1] !== undefined);
}

function teamDeclaration(action: 'create' | 'update', input: ResourceInput): PreparedEdit {
  const slug = named(input.team, 'team');
  const key = parseEditKey(`organization.teams[${slug}]`);
  const fields = teamFields(input);
  return {
    action,
    key,
    translate: (scope) => {
      const held = teamIn(scope, slug);
      if (held?.mode === 'absent') {
        return { edits: [set(key, {})], refuse: () => refused(absentTeam(slug)) };
      }
      if (action === 'create') {
        const value = Object.fromEntries(fields.length > 0 ? fields : [['name', slug]]);
        return {
          edits: [set(key, value)],
          ...(held
            ? {
                refuse: () =>
                  refused(
                    `The configuration already declares the team "${external(slug)}". Use "octoform edit team update".`,
                  ),
              }
            : {}),
        };
      }
      return {
        edits: fields.map(([field, value]) =>
          set(parseEditKey(`organization.teams[${slug}].${field}`), value),
        ),
        ...(held
          ? {}
          : {
              refuse: () =>
                refused(
                  `The configuration declares no team "${external(slug)}". Use "octoform edit team create".`,
                ),
            }),
      };
    },
  };
}

function teamDeletion(input: ResourceInput): PreparedEdit {
  const slug = named(input.team, 'team');
  const key = parseEditKey(`organization.teams[${slug}].mode`);
  return { action: 'delete', key, translate: () => ({ edits: [set(key, 'absent')] }) };
}

/**
 * Why adding somebody without saying as what would demote a maintainer. One the
 * configuration lists as a member is judged by what would change, because
 * GitHub reports an organization owner as a maintainer whatever is asked.
 */
function demotion(slug: string, login: string, listed: boolean): EditTranslation['guard'] {
  const change = `organization.membership.${slug}.${login}`;
  return async (octokit, owner, changes) => {
    const demotes = listed
      ? changes.some(
          ({ key, from, to }) =>
            sameName(key, change) && String(from).startsWith('maintainer') && to === 'member',
        )
      : (await readTeamRole(octokit, owner, slug, login)) === 'maintainer';
    return demotes
      ? refused(
          `"${external(login)}" is a maintainer of the team "${external(slug)}" on GitHub, and the ` +
            'configuration does not say so. Give --role member or --role maintainer.',
        )
      : undefined;
  };
}

function teamMember(action: 'add' | 'remove', input: ResourceInput): PreparedEdit {
  const slug = named(input.team, 'team');
  const login = named(input.user, 'user');
  const given = input.role ?? DEFAULT_TEAM_ROLE;
  const role = TEAM_ROLES.find((entry) => entry === given);
  if (role === undefined) throw invalid(`--role has to be one of ${TEAM_ROLES.join(', ')}.`);
  const list = (of: string): EditKey =>
    parseEditKey(`organization.teams[${slug}].membership.${of}`);
  const members = list('members');
  const maintainers = list('maintainers');
  const out = [remove(members, login), remove(maintainers, login)];
  return {
    action,
    key: action === 'add' && role === 'maintainer' ? maintainers : members,
    translate: (scope) => {
      const held = teamIn(scope, slug);
      if (action === 'add') {
        const maintains = holds(scope, maintainers, login);
        const kept = input.role === undefined && maintains;
        const [wanted, other] =
          role === 'maintainer' || kept ? [maintainers, members] : [members, maintainers];
        return {
          edits: [add(wanted, login), remove(other, login)],
          baseline: out,
          ...(held?.mode === 'absent' ? { refuse: () => refused(absentTeam(slug)) } : {}),
          ...(input.role === undefined && !maintains
            ? { guard: demotion(slug, login, holds(scope, members, login)) }
            : {}),
          ...(held
            ? {}
            : {
                creation: {
                  key: `organization.teams.${slug}`,
                  message: `There is no team "${external(slug)}" in the configuration or on GitHub. Declare it first with "octoform edit team create".`,
                },
              }),
        };
      }
      const authoritative = held?.membership?.authoritative === true;
      const listed = [members, maintainers].some((key) => holds(scope, key, login));
      return {
        edits: out,
        /** A login no list holds is compared with a file that does hold it. */
        baseline: listed ? [] : [add(members, login)],
        ...(authoritative
          ? {}
          : {
              refuse: () =>
                notAuthoritative(
                  login,
                  `The membership of the team "${external(slug)}"`,
                  `organization.teams[${slug}].membership.authoritative`,
                ),
            }),
      };
    },
  };
}

/** Whether the merged list of an organization key holds a name. */
function holds(scope: OwnerScope, key: EditKey, name: string): boolean {
  const held = valueAt(scope.organization, key.steps.slice(1));
  return Array.isArray(held) && held.some((item) => sameItem(key.steps, item, name));
}

function roleHolder(action: 'grant' | 'revoke', input: ResourceInput): PreparedEdit {
  const role = named(input.role, 'role');
  const kind = input.user === undefined ? 'teams' : 'users';
  const name = input.user === undefined ? named(input.team, 'team') : named(input.user, 'user');
  const key = parseEditKey(`organization.roles[${role}].${kind}`);
  return {
    action,
    key,
    translate: (scope) => {
      if (action === 'grant') {
        return { edits: [add(key, name)], baseline: [remove(key, name)] };
      }
      const authoritative =
        entryNamed(scope.organization?.roles, role)?.[1]?.authoritative === true;
      return {
        edits: [remove(key, name)],
        baseline: holds(scope, key, name) ? [] : [add(key, name)],
        ...(authoritative
          ? {}
          : {
              refuse: () =>
                notAuthoritative(
                  name,
                  `The role "${external(role)}"`,
                  `organization.roles[${role}].authoritative`,
                ),
            }),
      };
    },
  };
}

function accessLevel(action: 'grant' | 'revoke', input: ResourceInput): PreparedEdit {
  const kind = input.user === undefined ? 'teams' : 'users';
  const name = input.user === undefined ? named(input.team, 'team') : named(input.user, 'user');
  const level = action === 'grant' ? named(input.permission, 'permission') : 'none';
  return single(action, parseEditKey(`access.${kind}[${name}]`, input.repo), {
    op: 'set',
    value: level,
  });
}

/** One edit of one key. */
export function single(
  action: PreparedEdit['action'],
  key: EditKey,
  operation: EditOperation,
): PreparedEdit {
  return { action, key, translate: () => ({ edits: [{ key, operation }] }) };
}

function propertyValue(action: 'set' | 'unset', input: ResourceInput): PreparedEdit {
  const property = named(input.property, 'property');
  const key = parseEditKey(`properties[${property}]`, input.repo);
  if (action === 'unset') return single(action, key, unset);
  const values = input.values ?? [];
  return {
    action,
    key,
    translate: (scope) => {
      const type = entryNamed(scope.organization?.properties, property)?.[1]?.value_type;
      const several = type === 'multi_select';
      if (values.length > 1 && type !== undefined && !several) {
        throw invalid(`The property "${external(property)}" is ${type}, so it takes one --value.`);
      }
      const listed = several ? values.filter((value) => value !== '') : values;
      return { edits: [set(key, several || values.length > 1 ? listed : values[0])] };
    },
  };
}

function propertyDefinition(action: 'define' | 'delete', input: ResourceInput): PreparedEdit {
  const property = named(input.property, 'property');
  const entry = `organization.properties[${property}]`;
  if (action === 'delete') {
    const key = parseEditKey(`${entry}.mode`);
    return {
      action,
      key,
      translate: (scope) => {
        const holders = Object.entries(scope.repos ?? {})
          .filter(([, repo]) => {
            const value = entryNamed(repo.properties || undefined, property)?.[1];
            return isManaged(value) && !isCleared(value);
          })
          .map(([name]) => external(name));
        return {
          edits: [set(key, 'absent')],
          ...(holders.length === 0
            ? {}
            : {
                note:
                  `"repos" still declares a value of "${external(property)}" for ${holders.join(', ')}. ` +
                  'Planning blocks it until the value is taken out.',
              }),
        };
      },
    };
  }
  return single(action, parseEditKey(entry), { op: 'set', value: mappingFrom(input) });
}

/** The content of `--from`, which has to be one entry. */
function mappingFrom({ from }: ResourceInput): unknown {
  if (!isMapping(from)) throw invalid('The file of --from has to hold one mapping.');
  return from;
}

function ruleset(action: 'create' | 'update', input: ResourceInput): PreparedEdit {
  const name = named(input.ruleset, 'ruleset');
  const repository = input.repo;
  const key =
    repository === undefined
      ? parseEditKey(`organization.rulesets[${name}]`)
      : parseEditKey(`rulesets[${name}]`, repository);
  const value = mappingFrom(input);
  return {
    action,
    key,
    translate: (scope) => ({
      edits: [set(key, value)],
      refuse: (repo) => {
        const merged = repo === undefined ? scope.organization : resolvePolicy(scope, repo);
        const inherited = valueAt(merged, key.steps.slice(repository === undefined ? 1 : 2));
        const own =
          repository === undefined
            ? inherited
            : valueAt(entryNamed(scope.repos, repository)?.[1], key.steps.slice(2));
        if (action === 'create') {
          return own === undefined
            ? undefined
            : refused(
                `The configuration already declares the ruleset "${external(name)}". Use "octoform edit ruleset update".`,
              );
        }
        return own === undefined && inherited === undefined
          ? refused(
              `The configuration declares no ruleset "${external(name)}". Use "octoform edit ruleset create".`,
            )
          : undefined;
      },
    }),
  };
}

const command = (
  prepare: EditCommand['prepare'],
  repository: EditCommand['repository'],
  required: readonly EditOption[],
  choice: Pick<EditCommand, 'either' | 'any'> = {},
): EditCommand => ({ prepare, repository, required, ...choice });

const TEAM_FIELDS: readonly EditOption[] = ['name', 'description', 'privacy', 'parent'];
const HOLDER: readonly EditOption[] = ['user', 'team'];

/** Every command beside `set` and `unset`, by the words that name it. */
export const EDIT_COMMANDS: Readonly<Record<EditCommandName, EditCommand>> = {
  'team create': command((input) => teamDeclaration('create', input), 'none', ['team']),
  'team update': command((input) => teamDeclaration('update', input), 'none', ['team'], {
    any: TEAM_FIELDS,
  }),
  'team delete': command(teamDeletion, 'none', ['team']),
  'team add': command((input) => teamMember('add', input), 'none', ['team', 'user']),
  'team remove': command((input) => teamMember('remove', input), 'none', ['team', 'user']),
  'role grant': command((input) => roleHolder('grant', input), 'none', ['role'], {
    either: HOLDER,
  }),
  'role revoke': command((input) => roleHolder('revoke', input), 'none', ['role'], {
    either: HOLDER,
  }),
  'access grant': command(
    (input) => accessLevel('grant', input),
    'required',
    ['repo', 'permission'],
    { either: HOLDER },
  ),
  'access revoke': command((input) => accessLevel('revoke', input), 'required', ['repo'], {
    either: HOLDER,
  }),
  'property set': command((input) => propertyValue('set', input), 'required', [
    'repo',
    'property',
    'value',
  ]),
  'property unset': command((input) => propertyValue('unset', input), 'required', [
    'repo',
    'property',
  ]),
  'property define': command((input) => propertyDefinition('define', input), 'none', [
    'property',
    'from',
  ]),
  'property delete': command((input) => propertyDefinition('delete', input), 'none', ['property']),
  'ruleset create': command((input) => ruleset('create', input), 'optional', ['ruleset', 'from']),
  'ruleset update': command((input) => ruleset('update', input), 'optional', ['ruleset', 'from']),
};

/** Why the options given do not say what a command needs, when they do not. */
export function missingOption(
  name: EditCommandName,
  given: (option: EditOption) => boolean,
): { message: string; code: 'usage.missing-value' | 'usage.invalid-value' } | undefined {
  const { required, either, any } = EDIT_COMMANDS[name];
  const flags = (options: readonly EditOption[], last: string): string =>
    options.map((option) => `--${option}`).join(last);
  const missing = required.find((option) => !given(option));
  if (missing) return { message: `edit ${name} needs --${missing}.`, code: 'usage.missing-value' };
  if (either && either.filter(given).length !== 1) {
    return {
      message: `edit ${name} needs exactly one of ${flags(either, ' and ')}.`,
      code: either.some(given) ? 'usage.invalid-value' : 'usage.missing-value',
    };
  }
  return any && !any.some(given)
    ? { message: `edit ${name} needs one of ${flags(any, ', ')}.`, code: 'usage.missing-value' }
    : undefined;
}

/**
 * Check the options of a command and say what edits it stands for.
 *
 * @throws ConfigError when a value cannot be used. None is repeated when it
 *   looks like a credential.
 */
export function prepareResourceEdit(name: EditCommandName, input: ResourceInput): PreparedEdit {
  if (findCredentialShapedValue(input) !== undefined) {
    throw invalid(
      'A value looks like a GitHub token and was rejected. A configuration file must never hold a credential.',
    );
  }
  if (holdsSecret(input)) {
    throw invalid(
      'A value holds a secret of this run and was rejected. A configuration file must never hold a credential.',
    );
  }
  return EDIT_COMMANDS[name].prepare(input);
}
