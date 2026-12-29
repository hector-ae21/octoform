import type { CliCommandContract, CliContract } from './types/cli.js';

export type {
  CliChoiceContract,
  CliCommandContract,
  CliContract,
  CliOptionContract,
} from './types/cli.js';

/** The formats `--format` accepts. */
export const OUTPUT_FORMATS = ['text', 'json'] as const;

/** Who can see a team, as `--privacy` accepts it. */
export const TEAM_PRIVACIES = ['secret', 'closed'] as const;

/** The groups `ops interactions limit --to` accepts. */
export const INTERACTION_GROUPS = [
  'existing_users',
  'contributors_only',
  'collaborators_only',
] as const;

/** The durations `ops interactions limit --for` accepts. */
export const INTERACTION_DURATIONS = [
  'one_day',
  'three_days',
  'one_week',
  'one_month',
  'six_months',
] as const;

/** The families `init --include` adds. */
export const INIT_FAMILIES = ['labels', 'milestones'] as const;

/** The roles an invitation to an organization can carry. */
export const INVITATION_ROLES = ['admin', 'direct_member', 'billing_manager'] as const;

/** The invitation role taken when none is given. */
export const DEFAULT_INVITATION_ROLE = 'direct_member';

/** The roles a person can have on a team. */
export const TEAM_ROLES = ['member', 'maintainer'] as const;

/** The team role taken when none is given. */
export const DEFAULT_TEAM_ROLE = 'member';

/**
 * Every code a `--format json` document can carry, with its meaning. A code is
 * never reused with another meaning.
 */
export const ERROR_CODES = {
  'usage.unknown-command': 'The command or subcommand does not exist, or an argument is left over.',
  'usage.unknown-option': 'The option does not exist.',
  'usage.unused-option': 'The command does not use the option, alone or beside the others.',
  'usage.invalid-value': 'The value given to an option is not accepted.',
  'usage.missing-value': 'An option, or the value an option needs, is missing.',
  'config.not-found': 'A configuration file could not be read from disk.',
  'config.invalid': 'The configuration could not be understood.',
  'config.unknown-key': 'The configuration has a key that is not declared.',
  'config.not-applicable': 'A declaration or a command does not apply to the owner.',
  'config.legacy-owner': 'The configuration uses the single "owner" form.',
  'config.yaml-warning': 'The YAML parser warns about a configuration file, which was still read.',
  'config.unknown-selection': 'A selector names something the run does not have.',
  'config.not-editable': 'The key cannot be edited by a command and has to be edited by hand.',
  'config.edit-ineffective':
    'The edit would not mean what it says once the configuration files are merged.',
  'config.changed': 'A configuration file changed while the command ran.',
  'config.not-written': 'The configuration file could not be written.',
  'config.not-synchronized': 'GitHub was changed, or would be, without writing the configuration.',
  'auth.missing': 'No token was found.',
  'auth.rejected': 'GitHub refused the token.',
  'auth.scope': 'The token lacks a required scope.',
  'auth.no-user': 'No user is behind the token.',
  'github.error': 'A request to GitHub failed, or did not answer what was needed.',
  'github.rate-limit': 'A GitHub rate limit was reached or is close.',
  'github.unavailable': 'GitHub answered with a server error.',
  'github.not-found': 'What was asked for does not exist on GitHub, or the token cannot see it.',
  'plan.unsupported-schema-version': 'The saved plan has a schema version that is not supported.',
  'plan.octoform-version-mismatch': 'The saved plan was made by another octoform version.',
  'plan.expired': 'The saved plan has expired.',
  'plan.actor-mismatch': 'The saved plan was made by another account.',
  'plan.owner-identity-mismatch': 'An owner is not the account the saved plan was made against.',
  'plan.config-digest-mismatch': 'The resolved configuration changed since the plan was saved.',
  'plan.source-digest-mismatch': 'A configuration file changed since the plan was saved.',
  'plan.unreadable': 'The plan file could not be read, or is not a saved plan.',
  'plan.stale': 'GitHub no longer matches what the saved plan recorded.',
  'plan.incomplete': 'The saved plan leaves out what could not be read.',
  'plan.not-saved': 'No plan file was written.',
  'plan.unwritable': 'The path given cannot take a saved plan, which goes to a regular file.',
  'run.not-attempted': 'The owner was not run.',
  'run.declined': 'The question was declined, or got no answer.',
  'run.needs-permission': 'Destructive changes were not authorized by their flag.',
  'run.refused': 'The command refused to do what was asked, to protect the account.',
  'run.blocked': 'A change the command needs cannot be made, or waits for one that is pending.',
  'run.state-conflict': 'What GitHub holds does not allow the operation as it stands.',
  'run.unexpected': 'Something failed that octoform did not expect.',
  'run.unsupported-node': 'This Node.js is older than octoform requires.',
  'run.stale-build': 'The build is older than the source it was built from.',
  'run.repository-excluded': 'The repository asked for is excluded by the configuration.',
  'run.repository-archived': 'The repository asked for is archived.',
  'run.organization-left-out': 'A narrowed run leaves organization changes out.',
  'run.no-property-values': 'No repository holds a value of the property that stores types.',
  'audit.no-type': 'A repository has no type recorded.',
  'audit.no-description': 'A repository has no description.',
  'audit.no-topics': 'A repository has no topics.',
  'audit.too-many-topics': 'A repository has more topics than the limit.',
} as const;

/**
 * Every code a blocked change can carry, with its meaning. A code is never
 * reused with another meaning.
 */
export const BLOCKED_CODES = {
  'read.forbidden': 'GitHub refused to let the token read what the change needs.',
  'read.not-found': 'GitHub answered that what had to be read does not exist, or is not visible.',
  'read.rate-limited': 'A GitHub rate limit stopped the read the change needs.',
  'read.failed': 'The read failed: GitHub answered with an error or could not be reached.',
  'read.incomplete': 'GitHub answered without something the change needs, and reported no error.',
  'unsupported.owner-kind': 'A personal account does not have what the change needs.',
  'unsupported.plan': 'The plan of the account does not offer it on this repository.',
  'unsupported.visibility': 'GitHub does not offer it at the visibility of the repository.',
  'unsupported.setting': 'octoform does not know the setting.',
  'unsupported.value': 'The value is beyond what GitHub accepts here.',
  'unsupported.enforced': 'An organization or enterprise fixes it, so it cannot be changed here.',
  'declaration.missing': 'The configuration has to declare something else alongside it.',
  'declaration.invalid': 'What the configuration declares contradicts itself or cannot be kept.',
  'guard.lockout': 'It could take access away from the account the run is authenticated as.',
  'guard.actor-unknown': 'The account the run is authenticated as is unknown.',
  'reference.not-found': 'A declared name matches nothing that exists or can be seen.',
  'dependency.blocked': 'It waits for a change that is blocked.',
  'dependency.failed': 'A change it depends on was not applied.',
  'secret.unavailable': 'The environment variable that holds the value is not set or is empty.',
  'conflict.current-name': 'The current name is not one the configuration renames from.',
  'conflict.state': 'What GitHub holds makes the change impossible as it stands.',
} as const;

/**
 * Every code a warning on a change can carry, with its meaning. A code is never
 * reused with another meaning.
 */
export const WARNING_CODES = {
  'read.forbidden': 'GitHub refused to let the token check what the change affects.',
  'read.not-found': 'What had to be checked does not exist, or is not visible.',
  'read.rate-limited': 'A GitHub rate limit stopped the check of what the change affects.',
  'read.failed': 'The check of what the change affects failed.',
  'read.incomplete': 'What the change affects could not be fully checked.',
  'pull-request-cap.disabled': 'The pull request cap is off, so the number limits nothing yet.',
  'copilot.runner-replaced':
    'The write replaces an inherited runner, or drops its labels or group.',
  'removal.contents': 'Something else is deleted or detached along with it.',
  'rename.configuration': 'The configuration names the old name and has to be edited.',
  'rename.preserved': 'The rename keeps what the old name is attached to.',
  'workflow.affected': 'Workflows of the repository stop working as they did.',
  'change.irreversible': 'Changing the configuration back does not undo it.',
  'deploy-key.writes': 'A deploy key that can write has the access of an admin member.',
  'deploy-key.replaced': 'A deploy key is removed and added again to change it.',
  'pages.may-be-public': 'A site of a repository that is not public may be public.',
  'pages.no-certificate': 'HTTPS cannot be enforced until the domain has a certificate.',
  'security-configuration.moves': 'Attaching takes repositories from another configuration.',
  'ai-scan.credits': 'The scheduled AI scan uses AI credits each time it runs.',
  'webhook.plain-http': 'A webhook delivers without encryption.',
  'webhook.unverified-tls': 'A webhook delivers without verifying the certificate of the receiver.',
} as const;

/**
 * One command that edits the configuration of a resource. Every one asks before
 * writing and takes the same shared options.
 */
function editCommand(
  name: string,
  own: string,
  summary: string,
  taken: string[],
  scope: 'repository' | 'organization',
  unsynchronized = true,
  choices?: CliCommandContract['choices'],
): CliCommandContract {
  const sync = unsynchronized ? ['no-yaml-sync'] : [];
  const shared = [
    '[--config <path>]',
    '[--owner <login>]',
    '[--yes]',
    '[--allow-destructive]',
    ...(unsynchronized ? ['[--no-yaml-sync]'] : []),
    '[--format <text|json>]',
  ];
  return {
    path: ['edit', ...name.split(' ')],
    usage: `octoform edit ${name} ${own} ${shared.join(' ')}`,
    summary,
    mode: 'confirmed-write',
    options: ['config', 'owner', ...taken, 'yes', 'allow-destructive', ...sync, 'format', 'help'],
    classicScopes: scope === 'repository' ? ['repo'] : ['repo', 'admin:org'],
    ...(choices === undefined ? {} : { choices }),
  };
}

/** Canonical metadata used by help output and generated CLI reference data. */
export const CLI_CONTRACT: CliContract = {
  schemaVersion: 1,
  executable: 'octoform',
  summary: 'Declarative governance for GitHub repositories',
  commands: [
    {
      path: ['audit'],
      usage:
        'octoform audit      [--config <path>] [--owner <login>]... [--repo <name>] [--strict] [--fail-fast] [--format <text|json>]',
      summary: 'Inspect repositories and report configured audit findings.',
      mode: 'read-only',
      options: ['config', 'owner', 'repo', 'strict', 'fail-fast', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['init'],
      usage:
        'octoform init       --owner <login> [--repo <name>]... [--out <path>] [--include <labels|milestones>]... [--format <text|json>]',
      summary: 'Write a starting configuration from what an account already has.',
      mode: 'read-only',
      options: ['owner', 'repo', 'out', 'include', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['plan'],
      usage:
        'octoform plan       [--config <path>] [--owner <login>]... [--repo <name>] [--type <type>] [--strict] [--concurrency <n>] [--fail-fast] [--out <path>] [--expires-in <minutes>] [--format <text|json>]',
      summary: 'Compare desired and observed state without changing GitHub.',
      mode: 'read-only',
      options: [
        'config',
        'owner',
        'repo',
        'type',
        'strict',
        'concurrency',
        'fail-fast',
        'out',
        'expires-in',
        'format',
        'help',
      ],
      requires: { 'expires-in': 'out' },
      classicScopes: ['repo'],
    },
    {
      path: ['apply'],
      usage:
        'octoform apply      [--config <path>] [--owner <login>]... [--repo <name>] [--type <type>] [--yes] [--allow-destructive] [--strict] [--concurrency <n>] [--fail-fast] [--format <text|json>] | octoform apply --plan <path> [--config <path>] [--yes] [--allow-destructive] [--concurrency <n>] [--format <text|json>]',
      summary:
        'Plan again, request confirmation according to risk, and apply unblocked changes; or apply exactly a saved plan with --plan.',
      mode: 'confirmed-write',
      options: [
        'config',
        'owner',
        'repo',
        'type',
        'yes',
        'allow-destructive',
        'strict',
        'concurrency',
        'fail-fast',
        'plan',
        'format',
        'help',
      ],
      forms: {
        plan: ['plan', 'config', 'yes', 'allow-destructive', 'concurrency', 'format', 'help'],
      },
      classicScopes: ['repo'],
    },
    {
      path: ['edit', 'set'],
      usage:
        'octoform edit set   <key> <value> | --from <file> [--repo <name>] [--config <path>] [--owner <login>] [--yes] [--allow-destructive] [--no-yaml-sync] [--format <text|json>]',
      summary:
        'Set one key of the configuration of a repository or the organization, and apply the changes it causes. Asks first.',
      mode: 'confirmed-write',
      options: [
        'config',
        'owner',
        'repo',
        'from',
        'yes',
        'allow-destructive',
        'no-yaml-sync',
        'format',
        'help',
      ],
      classicScopes: ['repo'],
    },
    {
      path: ['edit', 'unset'],
      usage:
        'octoform edit unset <key> [--repo <name>] [--config <path>] [--owner <login>] [--yes] [--allow-destructive] [--format <text|json>]',
      summary:
        'Stop managing one key, and apply the changes a wider layer then causes. Asks first.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'repo', 'yes', 'allow-destructive', 'format', 'help'],
      classicScopes: ['repo'],
    },
    editCommand(
      'team create',
      '--team <slug> [--name <name>] [--description <text>] [--privacy <secret|closed>] [--parent <slug>]',
      'Declare one team, and create it.',
      ['team', 'name', 'description', 'privacy', 'parent'],
      'organization',
    ),
    editCommand(
      'team update',
      '--team <slug> [--name <name>] [--description <text>] [--privacy <secret|closed>] [--parent <slug>]',
      'Change what is declared of one team.',
      ['team', 'name', 'description', 'privacy', 'parent'],
      'organization',
    ),
    editCommand(
      'team delete',
      '--team <slug>',
      'Declare one team absent, which deletes it. Destructive.',
      ['team'],
      'organization',
    ),
    editCommand(
      'team add',
      '--team <slug> --user <login> [--role <role>]',
      'Put one person on a team, or move them between members and maintainers.',
      ['team', 'user', 'role'],
      'organization',
      true,
      { role: { values: TEAM_ROLES, default: DEFAULT_TEAM_ROLE } },
    ),
    editCommand(
      'team remove',
      '--team <slug> --user <login>',
      'Take one person off a team whose membership is authoritative. Destructive.',
      ['team', 'user'],
      'organization',
    ),
    editCommand(
      'role grant',
      '--role <role> [--user <login>] [--team <slug>]',
      'Give one person or team an organization role.',
      ['role', 'user', 'team'],
      'organization',
    ),
    editCommand(
      'role revoke',
      '--role <role> [--user <login>] [--team <slug>]',
      'Take an organization role that is authoritative from one person or team. Destructive.',
      ['role', 'user', 'team'],
      'organization',
    ),
    editCommand(
      'access grant',
      '--repo <name> --permission <level> [--user <login>] [--team <slug>]',
      'Give one person or team a level of access to a repository.',
      ['repo', 'permission', 'user', 'team'],
      'repository',
    ),
    editCommand(
      'access revoke',
      '--repo <name> [--user <login>] [--team <slug>]',
      'Declare that one person or team has no access to a repository. Destructive.',
      ['repo', 'user', 'team'],
      'repository',
    ),
    editCommand(
      'property set',
      '--repo <name> --property <name> --value <value>...',
      'Set the value of one custom property of a repository. An empty value clears it.',
      ['repo', 'property', 'value'],
      'repository',
    ),
    editCommand(
      'property unset',
      '--repo <name> --property <name>',
      'Stop managing one custom property of a repository. GitHub keeps the value.',
      ['repo', 'property'],
      'repository',
      false,
    ),
    editCommand(
      'property define',
      '--property <name> --from <file>',
      'Define one custom property of the organization.',
      ['property', 'from'],
      'organization',
    ),
    editCommand(
      'property delete',
      '--property <name>',
      'Declare one custom property absent, which deletes it. Destructive.',
      ['property'],
      'organization',
    ),
    editCommand(
      'ruleset create',
      '--ruleset <name> --from <file> [--repo <name>]',
      'Declare one ruleset of the organization, or of a repository.',
      ['ruleset', 'from', 'repo'],
      'organization',
    ),
    editCommand(
      'ruleset update',
      '--ruleset <name> --from <file> [--repo <name>]',
      'Replace one declared ruleset of the organization, or of a repository.',
      ['ruleset', 'from', 'repo'],
      'organization',
    ),
    {
      path: ['classify'],
      usage:
        'octoform classify   [--config <path>] [--owner <login>]... [--apply] [--yes] [--strict] [--fail-fast] [--format <text|json>]',
      summary:
        'Propose repository types and optionally write organization property values, after confirmation.',
      mode: 'conditional-write',
      options: ['config', 'owner', 'apply', 'yes', 'strict', 'fail-fast', 'format', 'help'],
      requires: { yes: 'apply' },
      classicScopes: ['repo'],
      mutationClassicScopes: ['repo', 'admin:org'],
    },
    {
      path: ['properties', 'sync'],
      usage:
        'octoform properties sync [--config <path>] [--owner <login>]... [--yes] [--strict] [--fail-fast] [--format <text|json>]',
      summary:
        'Synchronize the organization property schema and declared repository values, after confirmation.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'yes', 'strict', 'fail-fast', 'format', 'help'],
      classicScopes: ['repo', 'admin:org'],
    },
    {
      path: ['config', 'validate'],
      usage: 'octoform config validate [--config <path>] [--format <text|json>]',
      summary: 'Load and resolve a configuration, reporting its owners. Never contacts GitHub.',
      mode: 'read-only',
      options: ['config', 'format', 'help'],
      classicScopes: [],
    },
    {
      path: ['config', 'migrate'],
      usage: 'octoform config migrate  [--config <path>] [--write] [--format <text|json>]',
      summary:
        'Convert a legacy single-owner file to the multi-owner shape. Never contacts GitHub.',
      mode: 'conditional-write',
      options: ['config', 'write', 'format', 'help'],
      classicScopes: [],
      mutationClassicScopes: [],
    },
    {
      path: ['inspect', 'config'],
      usage:
        'octoform inspect config       [--config <path>] [--owner <login>]... [--repo <name>] [--type <type>] [--format <text|json>]',
      summary:
        'Print the fully resolved configuration for the selection, without credential values, which are refused when it loads. With --repo, what applies to that repository and which layer and file wrote each value; --type says which type it has, when a custom property would. Never contacts GitHub.',
      mode: 'read-only',
      options: ['config', 'owner', 'repo', 'type', 'format', 'help'],
      requires: { type: 'repo' },
      classicScopes: [],
    },
    {
      path: ['inspect', 'capabilities'],
      usage:
        'octoform inspect capabilities [--config <path>] [--owner <login>]... [--repo <name>] [--format <text|json>] [--strict] [--fail-fast]',
      summary:
        'Print what octoform determined each selected owner supports, and the evidence why. With --repo, also whether rulesets can be managed on that repository.',
      mode: 'read-only',
      options: ['config', 'owner', 'repo', 'format', 'strict', 'fail-fast', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['inspect', 'members'],
      usage:
        'octoform inspect members      [--config <path>] [--owner <login>]... [--format <text|json>] [--strict] [--fail-fast]',
      summary:
        'Print who owns, belongs to and collaborates on the organization, which invitations are waiting or failed, and which people the configuration names are not in it. Organizations only. Changes nothing.',
      mode: 'read-only',
      options: ['config', 'owner', 'format', 'strict', 'fail-fast', 'help'],
      classicScopes: ['read:org'],
    },
    {
      path: ['inspect', 'apps'],
      usage:
        'octoform inspect apps         [--config <path>] [--owner <login>]... [--format <text|json>] [--strict] [--fail-fast]',
      summary:
        'List the GitHub Apps installed in the organization, with their permissions and events. Organizations only. Changes nothing.',
      mode: 'read-only',
      options: ['config', 'owner', 'format', 'strict', 'fail-fast', 'help'],
      classicScopes: ['admin:org'],
    },
    {
      path: ['members', 'invite'],
      usage:
        'octoform members invite  --user <login> [--role <role>] [--config <path>] [--owner <login>] [--yes] [--strict] [--fail-fast] [--format <text|json>]',
      summary:
        'Invite one person to the organization. Asks first, and emails them. Organizations only.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'user', 'role', 'yes', 'strict', 'fail-fast', 'format', 'help'],
      classicScopes: ['admin:org'],
      choices: { role: { values: INVITATION_ROLES, default: DEFAULT_INVITATION_ROLE } },
    },
    {
      path: ['members', 'remove'],
      usage:
        'octoform members remove  --user <login> [--config <path>] [--owner <login>] [--yes] [--allow-destructive] [--strict] [--fail-fast] [--format <text|json>]',
      summary:
        'Remove one person from the organization, or withdraw the invitation they never answered. Destructive; asks first. Refused for the last owner, for the account running it and, when that is a GitHub App, for any owner.',
      mode: 'confirmed-write',
      options: [
        'config',
        'owner',
        'user',
        'yes',
        'allow-destructive',
        'strict',
        'fail-fast',
        'format',
        'help',
      ],
      classicScopes: ['admin:org'],
    },
    {
      path: ['members', 'convert'],
      usage:
        'octoform members convert --user <login> [--config <path>] [--owner <login>] [--yes] [--allow-destructive] [--strict] [--fail-fast] [--format <text|json>]',
      summary:
        'Turn one member into an outside collaborator, keeping only the repositories their teams allow. Destructive; asks first. Guarded like a removal.',
      mode: 'confirmed-write',
      options: [
        'config',
        'owner',
        'user',
        'yes',
        'allow-destructive',
        'strict',
        'fail-fast',
        'format',
        'help',
      ],
      classicScopes: ['admin:org'],
    },
    {
      path: ['ops', 'members', 'invite'],
      usage:
        'octoform ops members invite    --user <login> [--role <role>] [--config <path>] [--owner <login>] [--yes] [--strict] [--fail-fast] [--format <text|json>]',
      summary: 'The same as members invite.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'user', 'role', 'yes', 'strict', 'fail-fast', 'format', 'help'],
      classicScopes: ['admin:org'],
      choices: { role: { values: INVITATION_ROLES, default: DEFAULT_INVITATION_ROLE } },
    },
    {
      path: ['ops', 'members', 'remove'],
      usage:
        'octoform ops members remove    --user <login> [--config <path>] [--owner <login>] [--yes] [--allow-destructive] [--strict] [--fail-fast] [--format <text|json>]',
      summary: 'The same as members remove.',
      mode: 'confirmed-write',
      options: [
        'config',
        'owner',
        'user',
        'yes',
        'allow-destructive',
        'strict',
        'fail-fast',
        'format',
        'help',
      ],
      classicScopes: ['admin:org'],
    },
    {
      path: ['ops', 'members', 'convert'],
      usage:
        'octoform ops members convert   --user <login> [--config <path>] [--owner <login>] [--yes] [--allow-destructive] [--strict] [--fail-fast] [--format <text|json>]',
      summary: 'The same as members convert.',
      mode: 'confirmed-write',
      options: [
        'config',
        'owner',
        'user',
        'yes',
        'allow-destructive',
        'strict',
        'fail-fast',
        'format',
        'help',
      ],
      classicScopes: ['admin:org'],
    },
    {
      path: ['ops', 'members', 'withdraw'],
      usage:
        'octoform ops members withdraw  --user <login> [--config <path>] [--owner <login>] [--yes] [--strict] [--format <text|json>]',
      summary:
        'Cancel the invitation one person has not answered yet. Asks first. Organizations only.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'user', 'yes', 'strict', 'format', 'help'],
      classicScopes: ['admin:org'],
    },
    {
      path: ['ops', 'workflow', 'dispatch'],
      usage:
        'octoform ops workflow dispatch --repo <name> --workflow <file|id> [--ref <ref>] [--input <name=value>]... [--config <path>] [--owner <login>] [--yes] [--strict] [--format <text|json>]',
      summary: 'Start a run of one workflow on a branch or tag. Asks first.',
      mode: 'confirmed-write',
      options: [
        'config',
        'owner',
        'repo',
        'workflow',
        'ref',
        'input',
        'yes',
        'strict',
        'format',
        'help',
      ],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'workflow', 'enable'],
      usage:
        'octoform ops workflow enable   --repo <name> --workflow <file|id> [--config <path>] [--owner <login>] [--yes] [--strict] [--format <text|json>]',
      summary: 'Enable one disabled workflow. Asks first.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'repo', 'workflow', 'yes', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'workflow', 'disable'],
      usage:
        'octoform ops workflow disable  --repo <name> --workflow <file|id> [--config <path>] [--owner <login>] [--yes] [--strict] [--format <text|json>]',
      summary: 'Disable one workflow until it is enabled again. Asks first.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'repo', 'workflow', 'yes', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'run', 'cancel'],
      usage:
        'octoform ops run cancel        --repo <name> --run <id> [--config <path>] [--owner <login>] [--yes] [--strict] [--format <text|json>]',
      summary: 'Cancel one workflow run that has not finished. Asks first.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'repo', 'run', 'yes', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'run', 'rerun'],
      usage:
        'octoform ops run rerun         --repo <name> --run <id> [--failed] [--config <path>] [--owner <login>] [--yes] [--strict] [--format <text|json>]',
      summary: 'Run one finished workflow run again, whole or only its failed jobs. Asks first.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'repo', 'run', 'failed', 'yes', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'runners', 'list'],
      usage:
        'octoform ops runners list      [--repo <name>] [--config <path>] [--owner <login>] [--strict] [--format <text|json>]',
      summary:
        'List the self-hosted runners of the organization, or of one repository. Changes nothing.',
      mode: 'read-only',
      options: ['config', 'owner', 'repo', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'runners', 'remove'],
      usage:
        'octoform ops runners remove    --runner <name> [--repo <name>] [--config <path>] [--owner <login>] [--yes] [--allow-destructive] [--strict] [--format <text|json>]',
      summary:
        'Remove one idle self-hosted runner, which then has to be registered again. Destructive; asks first.',
      mode: 'confirmed-write',
      options: [
        'config',
        'owner',
        'repo',
        'runner',
        'yes',
        'allow-destructive',
        'strict',
        'format',
        'help',
      ],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'webhooks', 'deliveries'],
      usage:
        'octoform ops webhooks deliveries --url <address> [--repo <name>] [--config <path>] [--owner <login>] [--strict] [--format <text|json>]',
      summary:
        'List the last 30 deliveries of one webhook, without their content. Changes nothing.',
      mode: 'read-only',
      options: ['config', 'owner', 'repo', 'url', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'webhooks', 'redeliver'],
      usage:
        'octoform ops webhooks redeliver  --url <address> --delivery <id> [--repo <name>] [--config <path>] [--owner <login>] [--yes] [--strict] [--format <text|json>]',
      summary: 'Send one delivery of a webhook again. Asks first.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'repo', 'url', 'delivery', 'yes', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'interactions', 'show'],
      usage:
        'octoform ops interactions show   [--repo <name>] [--config <path>] [--owner <login>] [--strict] [--format <text|json>]',
      summary:
        'Print the limit on interactions of the organization, or of one repository. Changes nothing.',
      mode: 'read-only',
      options: ['config', 'owner', 'repo', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'interactions', 'limit'],
      usage:
        'octoform ops interactions limit  --to <group> --for <duration> [--repo <name>] [--config <path>] [--owner <login>] [--yes] [--strict] [--format <text|json>]',
      summary:
        'Limit for a time who can interact with the public repositories of the organization, or with one. Asks first.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'repo', 'to', 'for', 'yes', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
    {
      path: ['ops', 'interactions', 'clear'],
      usage:
        'octoform ops interactions clear  [--repo <name>] [--config <path>] [--owner <login>] [--yes] [--strict] [--format <text|json>]',
      summary: 'Remove the limit on interactions. Asks first.',
      mode: 'confirmed-write',
      options: ['config', 'owner', 'repo', 'yes', 'strict', 'format', 'help'],
      classicScopes: ['repo'],
    },
  ],
  options: [
    {
      id: 'config',
      syntax: '--config <path>',
      description: 'Configuration file',
      default: 'octoform.yml',
    },
    {
      id: 'owner',
      syntax: '--owner <login>',
      description:
        'Limit to one declared owner (repeatable); init takes exactly one, which needs no configuration',
    },
    {
      id: 'repo',
      syntax: '--repo <name>',
      description:
        'Limit to, or for ops and edit name, one repository; accepts "owner/name" to disambiguate; repeatable for init',
    },
    {
      id: 'type',
      syntax: '--type <type>',
      description:
        'Limit to repositories of one type; for inspect config, the type the repository has',
    },
    {
      id: 'user',
      syntax: '--user <login>',
      description: 'members, ops members, edit: the one person the command is about',
    },
    {
      id: 'role',
      syntax: '--role <role>',
      description:
        'members invite: admin, direct_member (default) or billing_manager; edit team add: member (default) or maintainer; edit role: the name of the organization role',
    },
    {
      id: 'workflow',
      syntax: '--workflow <file|id>',
      description: 'ops workflow: the file name or id of the workflow',
    },
    {
      id: 'ref',
      syntax: '--ref <ref>',
      description: 'ops workflow dispatch: the branch or tag to run on',
      default: 'the default branch',
    },
    {
      id: 'input',
      syntax: '--input <name=value>',
      description: 'ops workflow dispatch: one input of the workflow (repeatable)',
    },
    { id: 'run', syntax: '--run <id>', description: 'ops run: the id of the workflow run' },
    {
      id: 'failed',
      syntax: '--failed',
      description: 'ops run rerun: only the failed jobs and the ones that depend on them',
    },
    {
      id: 'runner',
      syntax: '--runner <name>',
      description: 'ops runners remove: the exact name of the runner',
    },
    {
      id: 'url',
      syntax: '--url <address>',
      description: 'ops webhooks: the address the webhook delivers to',
    },
    {
      id: 'delivery',
      syntax: '--delivery <id>',
      description: 'ops webhooks redeliver: the id of the delivery',
    },
    {
      id: 'to',
      syntax: '--to <group>',
      values: INTERACTION_GROUPS,
      description:
        'ops interactions limit: existing_users, contributors_only or collaborators_only',
    },
    {
      id: 'for',
      syntax: '--for <duration>',
      values: INTERACTION_DURATIONS,
      description: 'ops interactions limit: one_day, three_days, one_week, one_month or six_months',
    },
    {
      id: 'yes',
      syntax: '--yes, -y',
      description: 'Write without asking; does not authorize destructive changes',
    },
    {
      id: 'allow-destructive',
      syntax: '--allow-destructive',
      description:
        'apply, edit, members remove and convert, ops runners remove: authorize destructive changes; needed beside --yes, and without it replaces typing the owner login by y/N',
    },
    {
      id: 'from',
      syntax: '--from <file>',
      description:
        'edit set, property define and ruleset: take the value from a .yml, .yaml or .json file',
    },
    {
      id: 'no-yaml-sync',
      syntax: '--no-yaml-sync',
      description: 'edit: apply without writing the configuration file',
    },
    { id: 'team', syntax: '--team <slug>', description: 'edit: one team, by its slug' },
    { id: 'name', syntax: '--name <name>', description: 'edit team: the display name' },
    {
      id: 'description',
      syntax: '--description <text>',
      description: 'edit team: the description; an empty text clears it',
    },
    {
      id: 'privacy',
      syntax: '--privacy <secret|closed>',
      values: TEAM_PRIVACIES,
      description: 'edit team: who sees the team',
    },
    {
      id: 'parent',
      syntax: '--parent <slug>',
      description: 'edit team: the team above; an empty text moves it to the top',
    },
    {
      id: 'permission',
      syntax: '--permission <level>',
      description: 'edit access grant: read, triage, write, maintain, admin or a custom role',
    },
    { id: 'property', syntax: '--property <name>', description: 'edit property: one property' },
    {
      id: 'value',
      syntax: '--value <value>',
      description:
        'edit property set: the value, repeated for a multi_select; an empty value clears it on GitHub',
    },
    { id: 'ruleset', syntax: '--ruleset <name>', description: 'edit ruleset: one ruleset' },
    {
      id: 'apply',
      syntax: '--apply',
      description: 'Classify: record proposals instead of only printing them',
    },
    {
      id: 'strict',
      syntax: '--strict',
      description: 'Fail when a declaration does not apply to the owner that declared it',
    },
    {
      id: 'write',
      syntax: '--write',
      description: 'config migrate: update the file in place instead of only printing it',
    },
    {
      id: 'concurrency',
      syntax: '--concurrency <n>',
      description: 'Repositories planned or applied to at once',
      default: '4',
    },
    {
      id: 'fail-fast',
      syntax: '--fail-fast',
      description: 'Stop at the first owner that fails instead of continuing to the rest',
    },
    {
      id: 'out',
      syntax: '--out <path>',
      description:
        'plan: also save the plan as a JSON file apply --plan can consume; nothing is saved if an owner cannot be planned, and a path holding anything but a regular file is refused. init: the file to write (octoform.yml when left out), which must not exist',
    },
    {
      id: 'include',
      syntax: '--include <labels|milestones>',
      description: 'init: also write these families (repeatable)',
      values: INIT_FAMILIES,
    },
    {
      id: 'plan',
      syntax: '--plan <path>',
      description: 'apply: perform exactly the saved plan instead of planning again',
    },
    {
      id: 'expires-in',
      syntax: '--expires-in <minutes>',
      description: 'plan --out: how long the saved plan remains valid',
      default: '60',
    },
    {
      id: 'format',
      syntax: '--format <text|json>',
      values: OUTPUT_FORMATS,
      description: 'Output format; json writes one document to stdout',
      default: 'text',
    },
    { id: 'help', syntax: '--help, -h', description: 'Show this message' },
    { id: 'version', syntax: '--version, -v', description: 'Print the version' },
  ],
  credentials: [
    {
      names: ['GITHUB_TOKEN', 'GH_TOKEN'],
      sensitive: true,
      description: 'Token used for GitHub API calls. The first defined variable wins.',
    },
  ],
  exitCodes: [
    {
      code: 0,
      meaning: 'Success. No drift was found and nothing was blocked or failed.',
    },
    {
      code: 1,
      meaning: 'audit or plan found drift, or a confirmation was declined; nothing was written.',
    },
    {
      code: 2,
      meaning: 'The command line, or the resolved configuration, could not be understood.',
    },
    {
      code: 3,
      meaning: 'The token is missing, lacks a required scope, or was rejected by GitHub.',
    },
    {
      code: 4,
      meaning: 'At least one operation was blocked, or something could not be read.',
    },
    {
      code: 5,
      meaning: 'At least one operation, or the run itself, failed outright.',
    },
  ],
  errorCodes: Object.entries(ERROR_CODES).map(([code, meaning]) => ({ code, meaning })),
  notes: [
    'audit, plan, and classify without --apply are read-only.',
    'init only reads GitHub, writes one local file that did not exist, and needs no configuration.',
    'apply displays the current plan, counts the changes by risk, marks the sensitive and destructive ones, and requests confirmation unless --yes is present.',
    'With destructive changes apply asks for the owner login to be typed instead of y. --yes does not authorize them: without --allow-destructive nothing is applied for that owner and the exit status is 4. apply --plan then applies nothing for any owner.',
    'classify --apply and properties sync show what they would write and then ask, unless --yes is present.',
    'A question that gets no answer is declined, so an unattended run needs --yes.',
    'An option a command does not use, or one that would have no effect beside the others, is a usage error.',
    'Fine-grained tokens are authorized by GitHub per endpoint because they do not expose classic scope headers.',
    'A configuration that names several owners runs each of them in turn, in the order it names them.',
    'config validate and config migrate never contact GitHub.',
    'edit writes the configuration file first and then applies only the changes the edit causes; what was pending is counted and left to apply. Nothing is written when the edited configuration is invalid, would not mean what was asked, or needs a change that is blocked.',
    'edit takes one account. With --repo the key is one of that repository; without it, one of the organization, and a classic token then needs repo and admin:org.',
    'The edit commands of teams, roles, access, properties and rulesets are edit set under another name: the same questions, exit codes and JSON. The configuration cannot express deleting a ruleset.',
    'ops acts at once on one named target and leaves no desired state; apply never does any of it. members is another name of ops members, except for withdraw.',
    'members remove and members convert are destructive, in both spellings: they ask for the owner login to be typed instead of y, --yes does not authorize them, and without --allow-destructive the exit status is then 4.',
    'members, ops members, ops workflow, ops run, ops runners, ops webhooks and ops interactions take one account. With several declared owners and no --owner the exit status is 2 and nothing is asked of GitHub.',
    'ops workflow, ops run, ops runners, ops webhooks and ops interactions refuse a repository the configuration excludes or declares with manage: false.',
    'Without --repo, ops runners, ops webhooks and ops interactions act on the organization. A classic token then needs admin:org for its runners and interaction limits, and admin:org_hook for its webhooks.',
    'A write is not sent again after a network or server failure, since it may have taken effect.',
    'By default a failed owner is reported and the rest of the selection continues; --fail-fast stops after the first one that fails or is refused, and names those not run.',
    'With several owners the exit status is the most severe one: 5, then 3, 2, 4, 1 and 0.',
    '--repo has to name a repository a selected owner has, and --type a type the configuration declares or uses.',
    'Archived repositories are reported as skipped, unless the policy unarchives them.',
    'A run against more than one owner prints a total across every owner it reached.',
    'apply --plan verifies the octoform version, actor, owner identity, source and configuration digests, expiry and the current state on GitHub before applying anything; a stale or altered plan is refused, never repaired. Only --config, --yes, --allow-destructive and --concurrency can accompany it. With --config, a plan made with another configuration file is refused.',
    'Exit codes are frozen for the 1.x line: their meaning never changes once published here.',
    '--format json writes exactly one document to stdout, also when the run fails, and everything meant for people, questions included, to stderr. Its owners array has one entry per owner, in run order. --help stays text.',
  ],
};

/** Render terminal help from the same contract used by generated reference data. */
export function renderUsage(contract: CliContract = CLI_CONTRACT): string {
  const optionWidth = Math.max(...contract.options.map((option) => option.syntax.length)) + 3;
  const options = contract.options
    .map((option) => {
      const suffix = option.default ? ` (default: ${option.default})` : '';
      return `  ${option.syntax.padEnd(optionWidth)}${option.description}${suffix}`;
    })
    .join('\n');
  const credentials = contract.credentials
    .map((credential) => `  ${credential.names.join(' / ')}   ${credential.description}`)
    .join('\n');

  const summary = `${contract.summary.slice(0, 1).toLowerCase()}${contract.summary.slice(1)}`;

  return `${contract.executable} - ${summary}

Usage:
${contract.commands.map((command) => `  ${command.usage}`).join('\n')}

Options:
${options}

Environment:
${credentials}

${contract.notes.join('\n')}
`;
}
