# Changelog

All notable changes to this project are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project uses [Semantic Versioning](https://semver.org/). In `0.x`, a breaking
change bumped the middle number rather than the first; from `1.0.0` it bumps the
first. Security fixes are always a patch bump. See
[SECURITY.md](.github/SECURITY.md) for which versions get them.

## [1.6.1] - 2026-12-29

### Changed

- The documentation moved to <https://docs.harrechea.dev/octoform/>, in English and Spanish. The links of
  the package point there.

## [1.6.0] - 2026-12-29

### Changed

- Without arguments, `octoform` prints its help and exits with status `0`. It exited `2`
  before, so a script that relied on that failure must check its arguments itself.

## [1.5.2] - 2026-12-29

### Fixed

- `config migrate --write` overwrote the files without checking them when `git` could not
  be run, as in the container image, or failed. It now refuses, writes nothing and exits
  with status `2`. A file that `git` says is outside a working tree is written as before.

## [1.5.1] - 2026-12-29

### Fixed

- The Linux executables of 1.5.0 needed `libatomic`, which many systems do not have, and
  did not start there. They are now built with Node.js 24.24.0 and do not need it.

## [1.5.0] - 2026-12-29

Octoform can be run without Node.js. Configurations, commands and output from
`1.4` need no change.

### Added

- Single executables for Linux, macOS and Windows, on x64 and arm64, attached to
  each GitHub release and listed in its `SHA256SUMS`. They run without Node.js.
  They ignore `NODE_OPTIONS`, and the Windows and macOS ones are not signed with
  a paid certificate.
- A container image for `linux/amd64` and `linux/arm64`, published as
  `ghcr.io/hector-ae21/octoform` and `hectorarrechea/octoform` on Docker Hub. It
  runs as a user that is not root.

## [1.4.0] - 2026-12-29

The Dependabot runner and the AI scans of code scanning can be declared.
Configurations, commands and output from `1.3` need no change.

### Added

- `security.dependabot_runner` sets where Dependabot runs on a repository:
  `type`, `standard` or `labeled`, with a `label` and an optional `group` for
  labeled runners. GitHub takes those only on private and internal repositories
  with Actions enabled, and the change is blocked elsewhere.
- `security.ai_scan` turns the AI scans of a repository on and off:
  `pull_requests`, `repository` and `scheduled`, each managed on its own.
  Turning on the scheduled scan, which needs the repository scan, carries the
  warning `ai-scan.credits`, since each scan uses AI credits.
- `organization.security.ai_scan` sets `pull_requests` and `repository` for an
  organization, applied before its repositories.
- Where GitHub does not serve the AI scans, a scan declared on is blocked and
  one declared off is accepted.
- `init` writes the labeled Dependabot runner and the AI scans that are on.

## [1.3.2] - 2026-12-28

A `concurrency` that would skip work is refused by the library. Configurations,
commands and output from `1.3` need no change.

### Fixed

- `plan`, `apply`, `savePlan` and `applySavedPlan` refuse a `concurrency` that is
  not a positive integer with a `ConfigError`, before anything is asked of
  GitHub. `NaN` used to examine nothing and report no changes. `Infinity` and
  fractions are refused too, as `--concurrency` already did.
- The library exports `StoppedError` and `RateLimitError`, which it could already
  throw, so that a program can tell them apart.
- The notes on exit codes, in the help and the reference, speak of the `1.x` line
  instead of `v0`.

## [1.3.1] - 2026-12-28

A request that would reach another address is no longer sent. Commands and
output from `1.3` need no change, and neither does a configuration unless it
holds a name or a path that is refused now.

### Security

- A name that is `.` or `..`, such as that of a label or an environment, is refused
  before anything is sent. It used to resolve inside the path of the request, so
  that the request acted on another resource. The change that holds it fails, or
  its read is reported as failed, saying which part of the route it is.
- A configuration is refused when it loads, naming the key, if it holds `.` or
  `..` as the name of something a request names by its address: a repository, a
  branch, an environment, a label, a user, a team, an app or a custom property.
  The same applies to a `files[].path` or a `file_exists` with a `.` or `..`
  segment, such as `./a` or `a/../b`.

## [1.3.0] - 2026-12-25

Plans that are saved, reviewed and applied from a program. Configurations,
commands and output from `1.2` need no change.

### Added

- The library exports `savePlan` and `applySavedPlan`, which do what `plan --out`
  and `apply --plan` do, with the same checks. They print and ask nothing unless
  they are given an `io`.
- The README presents the [Octoform Action](https://github.com/hector-ae21/octoform-action),
  which shows the plan of a policy in the pull request that changes it.

## [1.2.0] - 2026-12-25

Decide what may run a workflow. Configurations, commands and output from `1.1`
need no change.

### Added

- `actions_policies`, for repositories and under `organization`: which events and
  which users, teams, apps and roles may run a workflow, and whether it needs a
  lockfile. A key that is left out keeps what GitHub stores, rules that Octoform
  does not know are kept, and no policy is deleted.
- `octoform init` writes the Actions policies that an account has.

## [1.1.0] - 2026-12-25

Start from what you have, and see where each value comes from. Configurations,
commands and output from `1.0` need no change.

### Added

- `octoform init --owner <login>` writes a configuration that declares what an
  account already has. It only reads GitHub, never overwrites a file, and checks
  that the plan of what it writes is empty. What cannot be written is named in a
  comment, with the reason. `--repo` limits it to some repositories, and
  `--include` adds labels or milestones.
- `octoform inspect config --repo <name>` shows the policy of one repository, and
  the layer and file that decided each value. `--type` gives a type that the
  configuration does not say.
- The library exports `initConfig`.

## [1.0.1] - 2026-12-25

Plans that say what GitHub will do. A review of `1.0.0` found cases where a plan
could weaken a protection, came back on every run, or failed in the middle.
Configurations, commands and output from `1.0.0` need no change.

### Changed

- `0.x` gets no more fixes. `1.0.0` said that it would get security fixes for one
  year. Update to `1.x`: configurations, commands and output from `0.9` need no
  change.
- The README and the schemas link to one edition of the documentation for every
  `1.x`.

### Fixed

- A field with no value in an entry of a list means "not managed", as it does
  everywhere else. An empty `required_approvals:` in a ruleset lowered the
  approvals to 0, an empty `bypass:` removed every exception, and an empty
  `restrict_pushes:` lifted the restriction.
- A ruleset that a repository inherits from its organization is not taken for a
  ruleset of the repository with the same name.
- Full ref names in rulesets, such as `refs/heads/main`, match the short ones
  that GitHub returns. They were planned again on every run.
- The check for a ruleset and `branch_protection` on the same branch leaves out
  rulesets that are disabled or that exclude the branch.
- The switch to `selected` repositories, in the Actions settings and the runner
  groups of an organization, is blocked when its list of repositories is. It was
  applied alone.
- Security configurations are detached in groups of 250 repositories, the most
  that one request takes.
- A milestone keeps the day in `due`. GitHub stored the day before, so it was
  planned again on every run.
- A `due` that is not a date, and a repository description with a newline, block
  that change with the reason. They made the run fail.
- A change of the type of a custom property is blocked, because GitHub does not
  allow it, and so is a stored default outside the new allowed values. The
  default of a `multi_select` is sent as a list.
- `prevent_self_review: true` in an environment without reviewers is not planned
  again on every run. GitHub does not store it.
- A team whose name leads to another slug is blocked, with the key to use. It was
  created again on every run. `rename_from` works without a `name`, and a team
  that moves under a new parent waits for it.
- An invitation to a repository that expired is replaced.
- Topics with capitals are not planned again on every run.
- A type declared with nothing under it can be used.
- `edit team remove` and `edit role revoke` end with status 4 when the change
  they ask for is blocked. They said that GitHub already matched.
- `edit` keeps the comments of the entries that do not change, and says how many
  comments a change removes. `edit set` refuses a text that YAML would shorten.
- `inspect members` and `inspect capabilities` fail when something could not be
  read, instead of reporting it as unknown or not visible.
- `config migrate --write` changes every file or none, and keeps comments, line
  endings and long lines.
- `properties sync` leaves alone the repositories that are excluded, not managed,
  archived or missing. `classify --apply` leaves alone the ones not managed.
- A token with `admin:org` passes the check for `read:org`.
- Two questions in one run can be answered from a pipe.
- `--option=value` is accepted, as well as `--option value`.
- A lost answer to `members invite` is reported as an invitation that may have
  been sent.

### Security

- The job that publishes the package no longer builds it or runs its scripts. The
  package is built in a job without permission to publish.

## [1.0.0] - 2026-12-25

The first stable version. What works in `1.0` keeps working in every `1.x`, and a
test checks it. Configurations, commands and output from `0.9` need no change.

### Added

- [What stays the same in `1.x`](docs/en/releases/compatibility.md): the contracts that a minor
  or patch version keeps, what can be added, and how something is retired.
- `cli.json`, attached to each release, lists the values that an option accepts
  when the set is closed, and the one taken by default.

### Changed

- `0.x` gets security fixes for one year after `1.0.0`, as patches of `0.9`.
- The note about the single `owner` form says that it keeps working, and that
  `octoform config migrate` converts it for a configuration that manages
  several accounts.

### Fixed

- A token that GitHub stops accepting during a run (`401`) stops the run, as a
  spent rate limit does: nothing more is read or written, what is left is
  reported as not attempted, and the error code is `auth.rejected`. The exit
  status is 5 when something had been sent to be written. A token refused from
  the start still ends with status 3.
- `edit` refuses a configuration file that its user cannot write, with
  `config.not-written`, before it asks anything. It used to replace the file on
  Linux and macOS.
- `inspect capabilities` fails, as the other commands do, when the token stops
  being accepted or the rate limit is spent while it reads. It used to report
  what it could not read as unknown and end with status 0.

### Removed

- **Breaking:** the deprecated exports of the library, and the types only they
  used: `Applicability`, `MergeSemantics`, `PlanLimits`, `RepoSelector` and
  `SemanticsEntry`.

  | Removed | Use instead |
  | --- | --- |
  | `APPLICABILITY` | `notApplicable`, which answers for one owner |
  | `PRECEDENCE`, `collectionSemantics`, `configModel` | `config-model.json`, attached to each release |
  | `findCredentialShapedValue` | `loadConfig`, which refuses a configuration that holds a credential |
  | `parseRepoSelector`, `narrowToQualifiedRepo` | `selectOwners` and `PlanSelector` |
  | `detectLimits` | `inspectCapabilities` |
  | `readOrganizationRulesets`, `readPropertyDefinitions`, `readOrganizationRoles`, `resolveOwnerNames`, `readTeamMembers` | `plan`, which reads what its policy declares |
  | `setPropertyValues` | `applyPropertyValues` with the changes of a plan |
  | `putPropertySchema`, `deletePropertySchema` | `applyOrganizationChanges` with the changes of a plan |

## [0.9.1] - 2026-12-25

A security fix for Windows, and a fix for listings that could read as empty.

### Security

- On Windows, `config migrate --write` runs the `git` found in `PATH`. A
  `git.exe` beside the configuration file could run in its place.

### Fixed

- A read whose answer still arrives without its body after it has been repeated
  fails. It used to be taken as an answer, so that a listing could read as empty.

## [0.9.0] - 2026-12-25

Editing: commands that change one part of the configuration file and apply only
that change. Values of the wrong type are now refused when the file loads.

### Changed

- **Breaking:** a value of the wrong type is refused when the configuration
  loads, instead of being sent to GitHub. Write booleans as `true` or `false`,
  without quotes: `yes`, `no`, `on` and `off` are text. Write numbers without
  quotes. Quote text that YAML reads as a number or a boolean, such as
  `name: '2024'`, `color: '000000'`, `owner: '2024'` or a custom property value
  `'true'`. Lists take no empty item.
- **Breaking:** numbers outside the range GitHub takes are refused:
  `required_approvals` (0 to 10 in a ruleset, 0 to 6 in branch protection), the
  merge queue counts (0 to 100) and waits (0 to 360, and 1 to 360 for the check
  timeout), `max_file_size` (1 to 100), `max_file_path_length` (1 to 32767),
  and `repository_id` and bypass role ids (at least 1). `allowed_merge_methods`
  takes only `merge`, `squash` and `rebase`.
- **Breaking:** an entry of `labels`, `milestones`, `environments`, `rulesets`,
  `branch_protection` or `files` without the field that names it is refused.
- The `default_value` of a property definition takes a list, as the published
  schema already did.
- A run asks GitHub for less. A security setting with an endpoint of its own is
  read only when the policy declares it, the account behind the token is asked
  for once, and `plan` reads each organization once and takes property values
  from the organization's listing. Commands that show every setting still read
  all of them.
- `getRepoDetail`, when given a policy, leaves out the security settings with
  an endpoint of their own that the policy does not declare.

### Added

- `octoform edit set` and `octoform edit unset`, which change one key of the
  configuration of a repository or the organization and apply only the changes
  that causes. The file is written before anything is changed on GitHub. It
  stops when a change would take along another difference pending on the same
  object, when GitHub changed while the question was open, and when a value
  holds a secret of the run, and it says when the edited file is an imported
  one. The library exports `edit`.
- `octoform edit team`, `edit role`, `edit access`, `edit property` and
  `edit ruleset`, which declare teams, organization roles, repository access,
  custom properties and rulesets without naming a key. Each one does what
  `edit set` does with the keys it changes. `edit team add` without `--role`
  never demotes a maintainer. A list of numbers takes no `add`
  and no `remove`, and `property unset` always writes the configuration file.
- The `--format json` codes `config.not-editable`, `config.edit-ineffective`,
  `config.changed`, `config.not-written`, `config.not-synchronized` and
  `run.blocked`.
- `octoform --version` and `-v`, which print the version.

### Fixed

- A repository value for a custom property declared with `mode: absent` is
  blocked in the plan, instead of being refused by GitHub.
- When the request limit is spent and resets later than a run waits, nothing
  more is sent. The error names the reset. `plan` lists the repositories it
  could not read and plans nothing for them, `apply` writes nothing more, and
  `apply --plan` no longer takes a reading cut short for a change in GitHub.
- `ensure_branches` naming the branch the default branch is renamed to no
  longer plans its creation, which GitHub refused after the rename.
- Protecting or publishing that branch waits for the rename.
- A blocked rename of the default branch now blocks the other `ensure_branches`
  entries, unless a branch of the new name is known to exist. What needs a
  blocked branch, its protection, its files or its Pages site, is blocked too.

## [0.8.1] - 2026-12-25

A security fix: no message repeats the text of a configuration file.

### Security

- Text of a configuration file could reach the terminal, logs or the
  `--format json` document. A warning of the YAML parser printed the line it was
  about, and a parse error quoted it, with any control characters as they were
  and, for example, a token written after an unknown tag such as `!env`, which
  the loader then refused "without repeating it". Only files that declared
  secrets or deploy keys were protected. No file is quoted now: an error gives
  the file, the line, the column and the reason in octoform's own words, in
  `config validate`, every command that loads a configuration and
  `config migrate`.
- A soft hyphen, the invisible mathematical operators (U+2061 to U+2064) and the
  tag characters (U+E0000 to U+E007F) in a name or a value were printed as they
  were, so text could be hidden on screen. They are shown escaped.

### Fixed

- What the YAML parser only warns about, such as an unknown tag, is reported as
  a warning of the run, with the code `config.yaml-warning`.
- The security policy lists the `ops` commands that write to GitHub, and no
  longer says that `properties sync` writes without asking.

## [0.8.0] - 2026-12-25

Operations: commands that act once on one named target, outside any plan. Also
Codespaces secrets, Copilot code review and the pull request creation cap.

### Added

- `octoform ops <area> <action>`, which acts once on one named target.
  `ops members invite`, `remove` and `convert` are the `members` commands.
- `ops members withdraw --user <login>` cancels a pending invitation.
- `ops workflow dispatch`, `enable` and `disable`, and `ops run cancel` and
  `rerun`, with `--failed` for the failed jobs only.
- The `--format json` code `run.state-conflict`.
- `ops runners list` and `remove`, for the self-hosted runners of an
  organization or a repository. A removal beside `--yes` needs
  `--allow-destructive`.
- `ops webhooks deliveries` and `redeliver`, without the content of any
  delivery.
- `ops interactions show`, `limit` and `clear`, for the temporary limit on who
  can interact with public repositories.
- `inspect apps`, the GitHub Apps installed in an organization.
- Codespaces secrets of a repository and of an organization, under
  `codespaces.secrets` and `organization.codespaces.secrets`, declared as the
  Actions secrets are.
- Copilot code review settings of a repository and of an organization, under
  `copilot.code_review` and `organization.copilot.code_review`: review effort,
  severity filter, what the review may use and which runner reviews.
- The pull request creation cap of a repository and of an organization, under
  `interactions.pull_request_cap` and `organization.interactions.pull_request_cap`,
  with the bypass list of a repository.

### Changed

- **Breaking:** `members invite`, `members remove` and `members convert` act on
  one account. With several declared owners, name it with `--owner`.
- **Breaking:** `members remove` and `members convert` are destructive. Beside
  `--yes` they need `--allow-destructive`, and without it they ask for the
  organization login to be typed. `removeMember` and `convertMember` need
  `allowDestructive` beside `yes`.

### Fixed

- An unknown option written as `--name=value` is reported without its value.
- Bidirectional controls and invisible characters are escaped in printed text,
  and the JSON document escapes the control characters it left as they were.
- A GitHub token holding underscores, dots or hyphens is recognized as a
  credential in a configuration.

## [0.7.0] - 2026-12-25

Secrets, webhooks, autolinks, deploy keys, GitHub Pages and the remaining
security settings of repositories and organizations.

### Added

- Secrets of a repository, of an environment and of an organization, under
  `actions.secrets`, `environments[].secrets` and `organization.actions.secrets`,
  and Dependabot secrets under `dependabot.secrets` and
  `organization.dependabot.secrets`. A value is named, never written: `from_env`
  gives an `OCTOFORM_SECRET_*` variable, sent sealed with the public key of the
  scope. `updated_since` sends it again, and `mode: absent` removes it. A change
  whose variable is not set is blocked as `secret.unavailable`. An organization
  secret also takes `visibility` and `repositories`; changing the visibility
  sends the value again.
- What Dependabot may read of an organization, under `organization.dependabot`:
  `default_level`, and `repositories`, the complete list of private or internal
  repositories it may read for updates.
- Webhooks of repositories and organizations, under `webhooks` and
  `organization.webhooks`: creation, updates and removal of hooks identified by
  their URL. A secret comes from an `OCTOFORM_SECRET_*` variable, and a change
  never removes a stored one unless the policy says so.
- Autolinks and deploy keys of a repository (`autolinks`, `deploy_keys`). GitHub
  has no way to update either, so a change removes the entry and creates it
  again, and puts the previous one back when the new one is refused, unless
  deploy keys are turned off. Entries the policy does not name are left alone,
  and only public keys are accepted.
- The GitHub Pages site of a repository (`pages`): creation from a workflow or a
  branch, the custom domain, enforced HTTPS and removal. A certificate that is
  not issued yet blocks enforcing HTTPS until a later run.
- More of `security`: the languages, query suite, threat model and runner of the
  code scanning default setup (`code_scanning`), the `code_security`,
  `advanced_security` and further secret scanning toggles, and the reviewers of
  the push protection bypass.
- The security settings of an organization (`organization.security`): code
  security configurations with their settings, defaults and attached
  repositories, the immutable releases policy, and the push protection setting of
  secret patterns.

### Changed

- **Breaking:** opening an environment from `deploy_from: protected_branches` to
  `any` is destructive, as opening it from branch patterns already was.
- Making a public repository private or internal is confirmed as a change that
  uses paid licenses (`cost`) when `code_security` or `advanced_security` is on
  or declared.
- Publishing a repository no longer waits for the secrets and variables of its
  environments. Its Pages site, and the further `security` settings added here,
  are sent after it, and not sent when it is not made public.

## [0.6.0] - 2026-12-25

GitHub Actions settings, complete environments, GitHub App tokens and a stable
JSON output for every command. Read the next two changes before you upgrade a
job that runs unattended or reads the JSON output.

**`--yes` no longer authorizes destructive changes.** An unattended
`apply --yes` whose plan removes something now applies nothing for that owner
and exits `4`; `apply --plan --yes` applies nothing from the file, for any
owner. To let it through, add `--allow-destructive`:
`octoform apply --yes --allow-destructive`. Library callers of `apply` add
`allowDestructive: true`.

**The `--format json` document is now `schemaVersion: 2`.** What version 1 had
under `data` is under `owners[].result`. `owners` is always a list, so a run
over one owner is a list of one, not a single object. `owner` is on the entry,
not inside its result, and an owner's error is `{ code, message }` instead of a
string.

### Added

- Every blocked change and every warning carries a stable code, `blockedCode`
  and `warningCode`, beside its text, as do blocked outcomes. The lists are
  exported as `BLOCKED_CODES` and `WARNING_CODES` and published as enums in
  `reference/cli-output.schema.json`.
- A change blocked, or warned, because something could not be read says why:
  the status and GitHub's message, a rate limit, or that GitHub could not be
  reached. A saved plan is not stale because that reason differs the second
  time.
- Every command that writes works with the token of a GitHub App installation,
  and with the one GitHub Actions provides, within their permissions. Such a
  token acts as the bot account of its app, such as `my-app[bot]`, and a saved
  plan can be applied by a later token of the same app. Of a personal account it
  lists the repositories the installation covers, private ones included. A bot
  account cannot be on a team or hold an organization role, so an authoritative
  membership or role does not have to name it. It does not remove or convert an
  organization owner. In the library, `authenticatedLogin` returns the bot login
  for such a token.
- The block `organization.actions`: which repositories run Actions, allowed
  actions, workflow token permissions, fork pull requests, retention,
  self-hosted runner access, the OIDC subject and its custom properties, runner
  groups and variables. Lists of repositories are complete, and a name that
  matches no repository blocks the change.
- Environments manage `team_reviewers`, `prevent_self_review`, `wait_minutes`,
  `deploy_from` (any, protected branches, or branch and tag patterns),
  `protection_apps`, `variables` and `mode: absent`. A team that already
  reviews an environment no longer blocks it.
- The repository block `actions`: permissions, selected actions, workflow token
  permissions, access level, fork pull request settings, artifact, log and cache
  limits, the OIDC subject and variables. Only the keys written are managed.
  Variable values are printed in plans.
- `--format json` works with every command. A run writes exactly one document
  to standard output, also when it fails, and everything meant for people,
  questions included, goes to standard error. The document names
  `octoformVersion`, `command` and `exitCode`, and carries `warnings`.
- Errors and warnings in that document have a stable `code`. The list is
  exported as `ERROR_CODES` and published in `reference/cli.json`.
- `reference/cli-output.schema.json`, the JSON Schema of the document, is
  published with each release.
- The library exports the types of the document, `ErrorCode` and `Problem`.
  `ConfigError`, `AuthError` and `RateLimitError` have a `code`, and
  `createClient` takes `ClientOptions`. `apply` also returns `outcomes`,
  `blocked`, `errors`, `skipped`, `declined` and `refused`, and audit findings
  have a `code`.
- `apply --allow-destructive`, and `allowDestructive` in `ApplyOptions`. With
  `--yes` it authorizes destructive changes. Without `--yes` it replaces typing
  the owner login by the usual `y/N`.
- `apply` and `apply --plan` count the listed changes as normal, sensitive and
  destructive, mark each sensitive and destructive line, and list the
  destructive ones together before the question.
- `classify --apply` and `properties sync` accept `--yes`.
- A configuration with a single `owner` gets one note on standard error. It
  keeps working in `0.x`, and `octoform config migrate` converts it.
  `loadConfigWithSources` returns `singleOwnerForm`.
- Reads are sent again after a network failure or a `500`, `502`, `503` or
  `504`, up to three more times with increasing delays. A change is never sent
  twice after such a failure, since it may already have taken effect.
- A rate limit is waited out, for any request, when GitHub asks for a minute or
  less, at most twice, with a note on standard error. A longer one fails at once
  and says when it resets. A `403` for a missing permission is not repeated.

### Changed

- **Breaking:** making a repository public is reported as `destructive`, so an
  unattended run needs `--allow-destructive` for it. It is also sent only after
  the planned rulesets, branch protection, access and environments of that
  repository, and not at all when one of them fails. Settings GitHub takes only
  on a public repository are sent after it, in the same run.
- Turning off a `security.` setting is reported as `sensitive`.
- **Breaking:** an environment declared without `reviewers` keeps the stored
  ones; `reviewers: []` removes them. Until now leaving the key out planned
  their removal.
- Printed text, help, schema descriptions and reference data use American
  spelling throughout. Audit output now starts with `Organization:`.
- `plan --out` writes the file whole or not at all, readable by its owner only
  even when it replaces a file that allowed more. It refuses, with exit status
  `2` and the code `plan.unwritable`, a path whose folder is missing or that
  holds anything but a regular file, such as a symbolic link, a device or a
  directory.
- An unsupported Node.js version and a stale build report
  `run.unsupported-node` and `run.stale-build` in the JSON document.
- **Breaking:** the `--format json` document is `schemaVersion: 2`. `data` is
  now `owners[].result`, one owner is a list of one, and `inspect config`
  follows the same shape. The `OutputEnvelope` type is removed in favor of
  `CliOutput`.
- **Breaking:** Node.js 22 or newer is required, since Node.js 20 reached end of
  life. On an older version the `octoform` command says so and exits with status
  `2`.
- **`--yes` does not authorize destructive changes.** Add
  `--allow-destructive` to unattended runs that are meant to remove something.
  Nothing is applied for an owner that has one without it, nor anything from a
  saved plan that holds one, and the exit status is `4`. A change whose risk is
  `cost` is treated the same way.
- With destructive changes, `apply` asks for the owner login to be typed
  instead of `y`.
- `classify --apply` and `properties sync` show what they would write and ask
  first. Unattended runs need `--yes`. Declining writes nothing and exits `1`.
  The same applies to the `classify` and `propertiesSync` functions, which
  take `yes`.
- An option that a command does not use is a usage error (exit `2`) instead of
  being ignored. So are `--expires-in` without `--out`, `classify --yes`
  without `--apply`, and, with `apply --plan`, anything but `--yes`,
  `--allow-destructive` and `--concurrency`. `--config`, `--strict` and
  `--fail-fast` were silently ignored there.
- A question that gets no answer says that an unattended run needs `--yes`.
- `@octokit/rest` is updated to version 22.
- REST requests ask for GitHub API version `2026-03-10`. Earlier releases
  declared `2022-11-28` but never sent it, so GitHub applied that version by
  default. `REST_API_VERSION` changes with it.
- A list that names one entry twice is refused when the configuration loads,
  naming the entry and its path. This covers labels, milestones, environments
  and their reviewers, rulesets and their bypass actors, branch protection and
  its restrictions, files, `ensure_branches`, team members and role holders.
  Some of these files loaded before and planned the same change twice, or a
  change that never went away. Two layers naming the same entry remain valid.
- A plan lists the changes of a repository in the order they are applied:
  environments, access, labels, milestones and properties now come before
  branch protection and rulesets. The changes themselves are the same.
- A planned seed file shows its size and SHA-256, and the change carries both.
  A saved plan whose seed file changed afterwards is refused, and `apply` does
  not write a file that differs from the planned one.
- A change that waits for an organization creation the plan blocked, such as a
  property value whose definition cannot be created, is blocked too.
- Removing a team with admin access to a repository, or lowering it, is blocked
  when the account the run is authenticated as has admin only through it, when
  that cannot be read, or when the account is unknown. Organization role
  revocations and team deletions that would take the account's own role are
  blocked unless it owns the organization, and so is demoting it from
  maintainer.
- Library callers that build a repository's `structure` by hand have to give
  `seedFiles` for each file to seed and, for `planRepo` with a team losing
  admin, `teamReach`. Without them those changes are blocked.
- The GitHub API register tells planned work from work nobody promised. An
  operation is `planned` only with a release still to come, `not-planned` with
  no target and a reason otherwise, or `excluded`. It used to report reads,
  events and releases already published as planned. `schemaVersion` is now `2`
  and the summary counts operations by status.

### Deprecated

- Programmatic exports that serve the internals of a plan or an apply:
  `readPropertyDefinitions`, `readOrganizationRoles`,
  `readOrganizationRulesets`, `readTeamMembers` and `resolveOwnerNames` (use
  `plan`); `putPropertySchema` and `deletePropertySchema` (use
  `applyOrganizationChanges`); `setPropertyValues` (use
  `applyPropertyValues`); `findCredentialShapedValue` (use `loadConfig`);
  `APPLICABILITY` (use `notApplicable`); `PRECEDENCE`, `collectionSemantics`
  and `configModel` (read `reference/config-model.json`); `detectLimits` (use
  `inspectCapabilities`); `parseRepoSelector` and `narrowToQualifiedRepo` (use
  `selectOwners` with a `PlanSelector`). All of them still work.

### Fixed

- A mistyped command or subcommand is refused as such, with exit status `2`,
  before the configuration is loaded, a token is looked for or GitHub is asked.
  So is a word a command does not take: `apply <name>` used to apply to every
  repository. Use `--repo <name>` for one.
- A read GitHub answered with `408`, or with a `200` whose body was lost on the
  way, is sent again like any other passing failure.
- Text from GitHub, from the configuration, from arguments and from file names
  is escaped wherever it is printed, including GitHub error messages and the
  keys of changes, so it cannot act on the terminal or forge a line. The JSON
  document keeps the text as it is.
- The README no longer says that `reference/permissions.json` ships with the
  package, and says which commands accept an installation token.
- `properties sync` no longer writes a property schema that already matches,
  and reads everything before it writes anything. It used to write the schema
  before finding that the recorded values could not be read.
- The help of `inspect config` no longer says that secrets are redacted.
  Credential-shaped values are refused when the configuration loads.
- The help lists `--strict` and `--fail-fast` for the commands that honor them.
- An organization role held only through a team no longer counts as held by the
  person. It is not planned for revocation, and a declared user is granted it.
- An organization owner declared as a team member no longer plans a change that
  never goes away.
- Deleting a team warns about the child teams GitHub deletes with it that the
  configuration does not declare.
- Organization rulesets, property values, team grants, seed files and branch
  protection wait for the property, team or branch the same run creates.
  Protection of a branch listed in `ensure_branches` is planned instead of
  blocked while the branch does not exist.
- Environments, labels and organization roles are matched without case, as
  GitHub does. A label that differs only in case is renamed.
- A team that has access through an organization role or the enterprise is no
  longer planned for removal or lowering on every run; the change is blocked
  with the reason.
- A `merge_queue` rule declared in part converges: the other parameters keep
  what GitHub holds, or take GitHub's defaults on a new rule.
- `reference/permissions.json` and `reference/capabilities.json` state the
  fine-grained permissions GitHub's own data lists for each route. A token built
  from the previous data was refused on organization role assignment and its
  reads, reading a team, reading collaborators, environments, private
  vulnerability reporting and repository property values, and renaming a branch.
  Reading a repository, a branch or a file, and writing property values, no
  longer ask for more than GitHub does. For labels and milestones either Issues
  or Pull requests is enough. Operations gain `additionalPermissions`,
  `alternativeProfiles` and `unlistedReason`, and fine-grained profiles gain
  `githubPermission`.
- `apply --plan` checks the classic scopes of the token as `apply` does, so a
  missing one is refused with exit status `3` before anything is written, and it
  warns when few API requests remain.
- `inspect capabilities` warns when few API requests remain. A missing scope
  still does not make it fail.

### Security

- A `files[].from` source has to be a regular file that stays beside the
  configuration once links are followed, and outside `.git`. It is checked again
  when it is read, and plans show its real path.
- `imports` reads only `.yml`, `.yaml` and `.json` files.
- `apply --plan` refuses a file that no longer holds a change another of its
  changes waits for, or that holds a change or an owner twice.
- `apply --plan` shows the configuration the plan names, also in the JSON
  document as `configPath`. With `--config` it refuses a plan made with another
  one. The plan has to record every configuration file that is loaded.
- A token is trimmed, and one holding whitespace or a control character is
  refused without being printed.
- A declared repository name that now leads to a renamed or transferred
  repository blocks the change with `reference.not-found`.
- A required workflow `repository` has to be written as `owner/name`. A bare
  name was looked up as `name/name`, which can belong to someone else.
- A saved plan whose configuration cannot be loaded no longer quotes why, since
  that can show a line of whatever file the plan names.

## [0.5.2] - 2026-12-24

A corrective release for organizations. Upgrade if a configuration gives an
organization role to teams with `authoritative: true`.

### Fixed

- An authoritative organization role that lists only `teams` no longer revokes
  the role from the account the run is authenticated as. When that account holds
  the role directly, the role is reported as blocked. Add the account to
  `users` to apply the rest.
- Correction to `0.5.1`: with the account behind the token unknown, an
  authoritative organization role could still be revoked from teams. Those
  revocations are now blocked, as the ones from users already were.
- An authoritative role or team membership that names nobody is reported as
  blocked, and the run exits with `4`. It used to be ignored without a word.
- A value declared at its default no longer plans a change on every run: a
  pattern rule with `negate: false` or an empty `name`, a key of a rule that
  is switched off, a partly declared `copilot_code_review`, a protection
  setting the write does not send, an empty `bypass_pull_request_allowances`
  and `values_editable_by: org_actors` on a property that stores no editors.
- A ruleset blocked over a bypass actor names the actors the policy declared
  instead of only their kinds.

## [0.5.1] - 2026-12-24

A corrective release. Everything `0.5.0` announced for organizations now takes
effect, a saved plan applies exactly what it recorded, and an update no longer
loses settings the policy does not mention. Read the first two entries before
upgrading: an unchanged configuration can plan new changes.

### Fixed

- An `organization` block is no longer ignored. `0.5.0` accepted and validated
  it, then dropped it before planning, whether it was written at the root, under
  an owner or in an imported file. A configuration that already declares one can
  plan organization changes for the first time after this upgrade: run
  `octoform plan` and read them before applying.
- `access` and `properties` combine key by key across `defaults`, `types`,
  `repos`, named policies and imports, as the reference documents. A repository
  that added one grant used to lose every grant it inherited, so inherited
  grants and values can appear in the next plan.
- Updating a ruleset keeps its stored `enforcement` and ref exclusions when the
  policy declares neither. It could turn on a disabled ruleset.
- Updating a ruleset keeps the rule parameters octoform does not model, such as
  `ignored_file_paths` or `required_reviewers`. They used to be dropped.
- A required status check keeps the application it is bound to, on rulesets and
  on classic branch protection. Losing it let any application satisfy the check.
- Writing a text custom property keeps its `regex`.
- A planned update of a ruleset or a protected branch describes what will be
  stored, and names every setting that is on. Kept settings looked removed,
  and two different states could print the same line.
- An empty block says nothing instead of cancelling what it inherits. A `null`
  still cancels a single setting, a list that is replaced whole, or one entry of
  a map.
- An owner declared with nothing under it no longer ends the run with a
  `TypeError`.
- A key such as `constructor` is reported as unknown instead of being accepted.
- `config migrate` moves `organization` under its owner with the other
  owner-level keys.
- `apply --plan` applies the whole file. Organization changes and property values
  used to be left out without a word, and repository rulesets failed, because
  the names they rely on did not survive being saved.
- `apply --plan` reads GitHub again before writing. When a saved change is no
  longer what a new plan would produce, nothing is applied for any owner and the
  run exits with `2`.
- `apply --plan` refuses a file that names an owner the configuration does not
  declare, or that another octoform version saved, and reports authentication
  and API errors with their documented exit codes.
- Every planned change ends with an outcome. One that nothing reports on counts
  as failed instead of disappearing from the total.
- A ruleset that names somebody whose id is unknown is failed rather than sent
  without them.
- `plan --out` saves nothing when an owner cannot be planned, and names the
  repositories it could not read.
- Logins, owners, team slugs and repository names match in any case, as they do
  on GitHub. A team member written `Ana` who is `ana` on GitHub used to be
  planned as one addition and one removal, and the guards that keep an account
  from losing its own access did not recognize it.
- Repository rulesets and environments are read across every page. One past the
  first page used to be planned as new.
- A failed read is no longer taken for an absent one. It is reported as could not
  be read, and nothing is planned from it: a file a classification rule needs, a
  custom property value, a workflow, a level of access, a code scanning state,
  or the list of environments, roles or rulesets.
- `classify --apply` writes nothing when the current property values cannot be
  read, and leaves out a repository when a file its rules need cannot be read.
  It used to move on to the next rule and could record the wrong type.
- Changing the reviewers of an environment keeps its wait timer, its self-review
  setting and its branch policy, which octoform now sends back. The change is
  blocked when they cannot be read.
- After renaming a repository, the rest of its changes use the new name.
- `audit`, `plan`, `classify` without `--apply` and `inspect members` run with a
  GitHub Actions token, which has no user behind it. They used to stop with a
  `403`.
- Exit codes follow their published meaning. An unexpected error exits with `5`
  instead of `1`, which means pending changes. `apply` no longer exits with `0`
  when it could not read a repository, and names it. Invalid YAML exits with
  `2`.
- With `--format json`, standard output is exactly one JSON document. Notes,
  headings and totals go to standard error. For several owners `data` is a list
  with one entry each, including the owners that failed.
- `--fail-fast` stops after an owner whose changes failed, not only after one
  that could not be reached, and names the owners it did not run.
- `audit` honours `--repo`.
- A team declared with `rename_from` has its members read under the slug it still
  has.
- A confirmation prompt whose input ends without an answer counts as a no
  instead of waiting forever.

### Changed

- `--owner`, `--repo` and `--type` are refused together with `apply --plan`,
  where they used to be ignored.
- A run narrowed by `--repo` or `--type` leaves organization changes out and
  says so. An organization is planned even when no repository matches.
- Library: the lookup table a ruleset change carries in `payload.context` is a
  plain object instead of a `Map`, `PlanSelector` accepts `repos` and
  `organization`, `PlanIdentity` accepts `octoformVersion`, and a plan can be
  rejected with `octoform-version-mismatch`.
- When the account behind the token is unknown, octoform blocks whatever could
  remove the last way back in: taking or lowering somebody's admin access,
  removals and demotions in an authoritative team or role, and removing or
  converting an owner.
- Two entries of the same map that differ only in case, such as the owners
  `Acme` and `acme`, are a configuration error that names both.
- What could not be read exits with `4` in `plan`, `apply`, `audit` and
  `classify`. A token refused for one owner exits with `3`. When owners end
  differently, the most severe status wins: `5`, `3`, `2`, `4`, `1`, `0`.
- A `--repo` that does not exist, a `--type` the configuration never mentions, and
  `--format json` on a command without JSON output exit with `2`.
- `plan`, `apply` and `audit` report archived repositories as skipped. `plan` no
  longer reads one unless its policy unarchives it.
- Lowering the admin access of the account octoform runs as is blocked, as
  removing it already was.
- Library: `readPropertyValues` returns `undefined` when the values are refused,
  `readRepoFile` and `authenticatedLogin` raise on a failure that is not an
  answer, access levels and classification results can be `UNREADABLE`,
  `orgRulesets` can be `null`, and `ExistingEnvironment` carries `protection`.
  `classify` and `propertiesSync` return the exit codes above instead of `0` or
  `1`, and plan and apply results can carry `skipped` and `unread`.
- The reviewed GitHub API surface moves to the REST description of 2026-12-22 and
  the GraphQL mutations of 2026-12-24: 1,428 operations, 91 of them new. Nothing
  octoform calls was removed.

## [0.5.0] - 2026-08-16

Octoform now governs the account above the repositories as well as the
repositories themselves, and finishes the repository surface it had started.
Two exported shapes moved, which is why this is a minor bump rather than a
patch: see **Changed**.

### Added

#### The organization itself

- An `organization` block, planned and applied like any other change rather
  than through a command of its own. Its profile, and what members may do
  without being asked: the base permission, what they may create, forking,
  Pages, web commit sign-off, deploy keys and projects.
- The base permission and the creation switches are reported as `sensitive`,
  because they reach every repository the organization owns including ones no
  policy names, and the organization is applied before any repository so a
  lowered floor is never briefly wider than the file asks for.
- Custom property definitions under `organization.properties`. The write
  endpoint replaces rather than patches, so the current definition is read
  first and every field the configuration is silent about is carried forward;
  definitions that could not be read block rather than being written over.
- Organization rulesets under `organization.rulesets`: the same rules a
  repository can carry, aimed at repositories selected by name or by custom
  property value. Every one is `sensitive`, since it reaches whatever its
  condition matches.
- Teams under `organization.teams`, keyed by the slug GitHub addresses each one
  by, with nesting. A child team waits for a parent the same run is creating,
  and is blocked rather than attempted when that creation fails.
- Team membership under `organization.teams.<slug>.membership`: additive unless
  the block says `authoritative`, and a pending invitation counts as somebody
  already asked, so nobody is invited twice.
- Organization role assignment under `organization.roles`, granting and
  revoking a role for users and teams.
- `octoform inspect members`: owners, members, outside collaborators, waiting
  and failed invitations, and which people the configuration names are in no
  part of the organization.
- `octoform members invite`, `members remove` and `members convert`: one login
  per invocation, each saying what it will do and asking first. Membership is
  deliberately not declarative — an invitation is an act addressed to a person,
  and an authoritative list would remove somebody the first time a name was
  mistyped.

#### The repository surface, completed

- Every repository ruleset rule type, target and condition, modelled as one
  table that reading, writing and comparison are all derived from.
- Ruleset bypass actors — users, teams, apps, repository roles, deploy keys and
  organization admins — resolved by name while reading, so an unknown name is a
  blocked line in the plan rather than an exception thrown mid-apply.
- Classic branch protection under `branch_protection`. A branch governed by
  both protection and a ruleset blocks on both sides: GitHub applies both and
  the stricter wins per rule, so neither block describes what is enforced.
- `access.users` and `access.teams`, with pending invitations read so a grant
  to somebody who is not a collaborator yet is not re-sent on every run.
  Revocation is spelled `none`, so deleting a line cannot silently remove
  access.
- Labels, milestones and repository custom property values, with `rename_from`
  and `mode: absent`.
- `repo.visibility`, `repo.archived`, `repo.template` and repository rename.
  Unarchiving is sent first and everything waits for it; archiving is sent last
  and only if everything else succeeded.
- The four repository settings only GraphQL exposes: `features.sponsorships`,
  `features.pull_requests`, `repo.issue_creation` and
  `repo.pull_request_creation`. `features.discussions` is now changeable
  instead of permanently blocked.
- Merge message defaults and `security.immutable_releases`.
- A warning when `security.code_scanning_default_setup` would disable a
  workflow that uploads code scanning results, which GitHub refuses without
  either side reporting a failure.
- A resource dependency graph: apply order comes from the graph rather than
  from the order the steps happen to be written in, and a dependent whose
  prerequisite failed is blocked rather than attempted.
- `octoform inspect capabilities --repo <name>`, reporting whether rulesets can
  be managed on one repository and what said so.
- A GraphQL transport, normalized against the REST one. A GraphQL response can
  carry data and errors together under HTTP `200`, so a request reports what
  arrived alongside what failed instead of letting a partial observation read
  as a complete one. Failures are reduced to the same vocabulary a REST status
  carries, an unrecognized error type is treated as unavailable rather than as
  a confirmed absence, and one failed field narrows to the same `UNREADABLE`
  sentinel a REST read produces — so the planner blocks it for the same reason
  and cannot tell which transport observed it. Reads are retried only while
  every failure is transient and nothing arrived; a mutation is never retried.

### Changed

- `Change.repo` is now optional. An organization setting has no repository to
  name, and inventing one would make it group and count as though it did.
  Programmatic callers that read `change.repo` as a string have to handle its
  absence.
- `planOrganization`, `setPropertyValues` and `putPropertySchema` take
  different arguments. The first now receives the organization as it stands
  rather than only its settings; the other two take a list of repositories and
  a body built by the caller, because a definition has to be read before it is
  written.
- `classify --apply` and `properties sync` send thirty repositories per
  request. Neither did, and exceeding that limit is the ordinary case for an
  organization large enough to want either command.

### Fixed

- `properties sync` no longer clears the fields it says nothing about. It sent
  the allowed values alone, which on a property that already existed reset its
  description, its default value and who may edit it — every run, silently.
- Two different lists of objects of the same length no longer compare as
  identical when a ruleset is compared. They were rendered with `String`,
  which turns every object into the same text, so a rule that had changed could
  read as unchanged.
- Updating a ruleset no longer deletes the rules octoform does not model, or
  the ones the policy does not mention. The update replaces the whole rule
  list, and what was not sent back was being removed with nothing in the plan
  to say so.
- An undeclared ruleset key is no longer treated as a demand for GitHub's
  default, which made every run offer to strip approvals and protections
  nobody had asked about.
- A seeded file is read as bytes. Round-tripping through UTF-8 replaced every
  byte that was not valid text, corrupting anything that is not text.
- A seeded file's existence is checked on the branch it would be created on
  rather than on the default branch, which seeded a second copy.
- The topics, PUT/DELETE toggle, code scanning and branch rename steps record
  their failures, so anything depending on them is blocked instead of
  attempted.
- `config migrate` moves a `repos` block at an imported file's root under the
  account the root file declares, instead of refusing the whole migration.

## [0.4.1] - 2026-08-15

Found by running `0.4.0` against real multi-account configurations rather than
against fixtures. Every change is compatible: no exit class, schema, or
exported signature moved.

### Fixed

- `config migrate` no longer produces a configuration that fails to load. It
  converted the root file's `owner` to `owners` while leaving a `repos` block
  at the root of an imported file, and that block is accepted beside `owner`
  but rejected beside `owners`. The migration now stops, names the files that
  have to move first, and writes nothing. Imports that keep repositories out
  of their root migrate exactly as before.
- A setting whose current value could not be read is explained from what was
  observed instead of guessing at a commercial plan. Where repository
  visibility settles the question — GitHub hides scanning settings outside a
  public repository without Advanced Security — the report says so; where it
  does not, the report says only that the value could not be read.
- A plan summary reports how many repositories carry blocked work. The buckets
  are exclusive so they sum to what was scanned, which files a repository that
  is both changed and blocked under `changed` alone; that count is now stated
  alongside the totals instead of being left implicit.

### Added

- `PlanSummary` gains `blockedRepositories`, the number of repositories with at
  least one blocked change whether or not they also changed. Adding a field is
  a compatible change.

## [0.4.0] - 2026-08-15

### Added

- One configuration can now describe several GitHub accounts. A root `owners`
  mapping keyed by GitHub login replaces the need for one file per account, and
  the root of the file holds whatever those accounts share. Each account is
  planned and applied in the order it is declared.
- A root `version` field states which configuration contract a file is written
  against. Version `1` is the only accepted value. It is optional for a
  single-owner file and required whenever `owners` is used.
- A root `policies` mapping declares named, reusable policy fragments. Any
  layer folds them in through its own `policies` list, before that layer's own
  keys, and a policy may reference other policies.
- `--strict` fails a run when a configuration declares something that does not
  apply to the account that declared it, instead of reporting it and
  continuing.
- A generated `config-model.json` reference artifact publishes the precedence
  chain and the combining rule of every collection in the configuration model.
- `--owner <login>` narrows `audit`, `plan`, `apply`, `classify`, and
  `properties sync` to the named account(s), repeatable, and rejects a login
  the configuration does not declare.
- `--repo` accepts a qualified `owner/name` to resolve a repository name
  declared under more than one selected owner; an unqualified name that
  matches more than one selected owner is rejected with the qualified forms.
- A run touching more than one declared owner, or narrowed by a selector,
  prints a scope summary of which owners are selected and which were excluded.
- `octoform config validate` loads and reports a configuration without
  contacting GitHub.
- `octoform config migrate` converts a single-owner file to the multi-owner
  shape, previewing by default; `--write` updates the file in place and
  refuses to run against a file with uncommitted git changes.
- `discoverOwner` resolves an owner's kind and GitHub's numeric identity for
  it in one call, replacing the need to trust a login alone; `detectOwnerKind`
  is now a thin projection over the same discovery, sharing its cache.
- Capability decisions carry status, reason, source, and an observation
  timestamp instead of a bare boolean. `detectRulesetCapability` replaces
  `detectPrivateRulesetCapability` and reports `supported`, `forbidden`, or
  `unknown` — an opaque `404` no longer reads the same as a confirmed denial.
- Requests now send the pinned `X-GitHub-Api-Version` header, published as
  `REST_API_VERSION`.
- `requireScopes` now also returns the core rate-limit budget, read from the
  same response rather than a dedicated request. `audit`, `plan`, `apply`,
  `classify`, and `properties sync` print a one-line warning when it is low
  enough to threaten the rest of the run.
- `detectLimits` is now cached per owner for the life of the client, the same
  way owner discovery already was.
- Every planned change now carries a stable `id`, `owner`, `operation`
  (`create`/`update`/`attach`/`detach`/`delete`), and `risk`
  (`normal`/`sensitive`/`destructive`/`cost`), so a result can be correlated
  with the operation that produced it across a run and across output formats.
- `--concurrency <n>` bounds how many repositories `plan` and `apply` work on
  at once per owner (default 4). Two runs against unchanged state now produce
  operations in the same order regardless of API response timing.
- A failure in one owner no longer aborts the rest of the selection: by
  default the run continues to every other owner and reports each outcome
  isolated from the others; `--fail-fast` stops at the first failure instead.
  A run against more than one owner prints a total across every owner reached.
- A repository whose plan cannot even be computed is now reported as a
  distinct failure rather than silently treated as "no changes."
- `octoform plan --out <path>` saves a versioned plan artifact:
  actor, target owners' numeric identity, a digest of the resolved
  configuration and of every source file that contributed to it, an
  observation time, and an expiry (`--expires-in <minutes>`, default 60).
- `octoform apply --plan <path>` applies exactly that saved plan instead of
  planning again. It refuses a plan whose schema version, actor, owner
  identity, configuration digest, source digests, or expiry no longer match,
  each with its own distinct reason — a stale or altered plan is never
  silently repaired or re-planned.
- `createClient` accepts an explicit token or token-provider function, checked
  before `GITHUB_TOKEN` and `GH_TOKEN`.
- A configuration value shaped like a GitHub token (`ghp_…`, `github_pat_…`,
  and other issued-token prefixes) is now rejected at load time, naming the
  YAML path without echoing the value. Mapping keys are checked too: a token
  pasted where a login or a repository name belongs is reported against its
  parent, so the error never repeats it.
- Exit codes are now a documented, frozen set of classes for the `v0` line:
  `0` success, `1` drift found or apply declined, `2` usage/configuration
  error, `3` authentication or permission failure, `4` an operation was
  blocked, `5` an operation or the run itself failed.
- `octoform inspect config` prints the fully resolved configuration for the
  selected owners. Offline, like `config validate`.
- `octoform inspect capabilities` prints, per selected owner, its kind,
  numeric identity, organisation-ruleset availability, and any declaration
  that does not apply to that owner.
- `--format json` wraps output in a versioned envelope
  (`{ schemaVersion, command, data }`). Supported by `plan`, `inspect config`,
  and `inspect capabilities` in this release; other commands remain text-only.
- `printable` renders a value that came from GitHub or from a configuration
  file safely for a terminal, and every report now goes through it.

### Changed

- Unknown configuration keys are now rejected instead of ignored. The error
  names the file, the YAML path, and the closest declared key.
- Values of the wrong kind, such as a single value where a list is required,
  are rejected with their YAML path.
- Notes about declarations that do not apply to an account are now reported for
  every command rather than only during `audit`.
- `loadConfig` returns a resolved configuration holding one scope per owner
  rather than a single-owner object, and `resolvePolicy`, `repoType`, and
  `isExcluded` take one of those scopes. Configuration files are unaffected;
  programmatic callers that read `config.owner` read `config.owners[n].owner`.
- A blocked ruleset change on a private repository now states the specific
  reason the capability was unavailable, instead of a single generic message.
- `PlanOptions.rulesetsEnforcedOnPrivate: boolean` is now
  `PlanOptions.rulesetCapability: CapabilityResult`. Only programmatic callers
  of `planRepo` are affected.
- `audit`'s and `apply`'s previous ad hoc `0`/`1` exit codes now follow the
  frozen classes above. A script that only checked "zero or not" is
  unaffected; one that branched on the exact previous number should not have.
- `mapWithConcurrency`, `DEFAULT_CONCURRENCY`, `errorMessage`, and
  `errorStatus` are no longer exported from the package entry point. They
  were internal execution and error-classification helpers, never part of the
  documented programmatic API.
- `buildPlanArtifact` and `verifyPlanArtifact` take the authenticated actor
  and the owners' numeric identities as data rather than a client, and
  `verifyPlanArtifact` is now synchronous. Deciding whether a saved plan is
  still valid no longer performs requests of its own. Only programmatic
  callers are affected.

### Security

- A declared owner is now checked against GitHub's own login format when the
  configuration loads, and rejected with the reason when it cannot be one: a
  path separator, a control character, a leading or trailing hyphen, a length
  over 39, or a character GitHub does not issue. Every declared owner is asked
  of the API by login, so this turns an unusable value into one error naming
  the file and the path instead of an opaque `404` several requests later. No
  configuration that previously worked is affected — a login this rejects
  could not have resolved to an account.
- Repository names, descriptions, topics, custom-property values and API error
  text are writable by anyone with access to the account being audited, which
  is not always the person running octoform. Control characters in any of them
  are now escaped before they are printed, so a crafted value can no longer
  emit terminal escape sequences that overwrite lines already on screen, hide
  a blocked change from the report, or imitate the confirmation prompt
  `apply` shows before it changes anything.

### Compatibility

- Existing single-owner configurations keep their exact meaning and produce the
  same plans. `owner`, `defaults`, `types`, `repos`, `classify`, `audit`, and
  `exclude` at the root are unchanged.
- Root-level `repos` is rejected only when combined with `owners`, where a bare
  repository name no longer identifies one repository.

### Internal

- Every type and interface now lives under `src/types/`, grouped by domain
  instead of scattered across the module that happened to use it first. Public
  exports are unaffected; this is a source-organization change only.
- Determinism, layering, selector narrowing, no-op stability and owner
  isolation are now checked as properties over generated configurations and
  generated observed state, alongside an adversarial suite covering confusable
  logins, hostile repository names, import and policy cycles, and unreadable
  state. Generated cases are seeded, so a failure reports the seed that
  reproduces it.

## [0.3.2] - 2026-08-14

### Compatibility

- This is a maintenance-only patch for `0.3.1`. It does not add or remove
  configuration fields, CLI commands, public exports, managed GitHub
  capabilities, or plan/apply behavior. Existing `0.3.1` configurations and
  integrations remain compatible without migration.

### Changed

- Standardized formatting and the local verification entry points so the same
  deterministic checks cover source, generated artifacts, tests, builds, and
  the packed package.
- Hardened pull-request and release workflows with pinned actions, explicit
  permissions, bounded execution, concurrency controls, and a supported Node
  `20`, `22`, and `24` verification matrix.
- Added pull-request dependency review, scheduled and pull-request CodeQL
  analysis for application and workflow code, and verified repository-level
  secret scanning with push protection.
- Added scheduled read-only detection of structural REST contract changes and
  GraphQL mutation drift without automatically accepting a new API baseline.
  A failed audit opens or refreshes one maintainer-review issue, preserves the
  failed workflow signal, and closes the notice after the contract is clean.
- Enforced valid TSDoc as the only authored comment format in production and
  tooling source, with automated rejection of narrative comments, directives,
  disabled code, and references to private planning material.

### Documentation

- Added deterministic configuration-schema, CLI, capability, and permission
  manifests with complete implemented-route coverage and SHA-256 checksums for
  immutable release assets.
- Added a deterministic, machine-readable TypeDoc reference for every
  supported programmatic export, with validation that rejects undocumented
  declarations and stale generated output.
- Replaced the application README with a complete product overview and safe
  packed-package quick start linked to the versioned documentation site.
- Moved the maintained configuration, command, architecture, security, and
  example documentation to the dedicated `octoform-docs` repository so public
  guidance is published and versioned through one canonical source.
- Added an audited `v0.3.1` behavior baseline covering the published artifact,
  CLI and exit behavior, configuration surface, desired-state coverage, REST
  operations, authentication boundaries, and confirmed documentation gaps.
- Added a reproducible disposition register for 1,063 relevant REST operations
  and 274 GraphQL mutations, with pinned source evidence and verification that
  blocks unreviewed API surface changes.

## [0.3.1] - 2026-08-12

### Fixed

- Private repositories owned by personal accounts no longer have their
  rulesets blocked merely because organisation-wide rulesets do not exist for
  that kind of owner. `plan` now probes the capability for each private
  repository and current token through GitHub's read-only branch-protection
  endpoint, which has the same plan availability as repository rulesets. This
  supports GitHub Pro benefits such as Education without hard-coding plan
  names, while still blocking a ruleset when the owner plan or token does not
  permit it.

## [0.3.0] - 2026-08-10

### Added

- `plan`/`apply` now correct an **existing** environment's `reviewers`, not
  just create the environment when it's missing. GitHub's list endpoint
  already returns each environment's required-reviewers rule, so this costs
  no extra request. Reviewers are compared as a set — order is never drift,
  same as `topics`.
- An environment whose required reviewer is a **team** is reported as
  blocked rather than corrected: octoform only resolves a declared reviewer
  to a *user* id, so it has no way to compare against — or safely write over
  — a team's protection. Reading that case as "no reviewers" would have made
  a normal-looking change quietly replace the team the moment `apply` ran.
- A domain-model diagram
  of the actual types behind `plan()` — what's declared, what's observed, and
  the `Change` produced by comparing them.

### Changed

- **Breaking (type-level):** `RepoStructure.environments` is now
  `ExistingEnvironment[]` (`{ name, reviewers }`) instead of `string[]`. Only
  affects programmatic use of `getRepoDetail`'s return value directly — the
  CLI and `octoform.yml` are unaffected.

## [0.2.1] - 2026-08-10

The configuration model was complete in 0.1.0; `apply` was not. This closes
that gap — everything the YAML can declare, `apply` now carries out — and
turns the branching scheme this tool prescribes on the tool itself.

0.2.0 was tagged but never published: the release pipeline caught the
`--help` exit code below and stopped before publishing, which is what it is
there for. Nothing was released under that number, so this is the first
version carrying any of the changes here.

### Added

- `plan`/`apply` now cover the rest of the configuration model: rulesets
  (created and updated in place, comparing only the rules octoform models, so
  a rule somebody added by hand is never silently stripped), environments,
  `ensure_branches`, file seeding, default-branch renaming, and the
  `automated_security_fixes` / `private_vulnerability_reporting` toggles.
- Renaming a default branch names the workflow files that will break. GitHub
  redirects the branch and retargets open pull requests, but a workflow that
  says `branches: [master]` keeps parsing and quietly stops matching anything;
  `plan` reads the workflows first and reports which ones do that.
- `default_branch.rename_from` gates the rename to names the configuration
  anticipated. A repository whose default branch is not on that list is
  reported, not renamed.
- `octoform classify`: proposes a type for each unclassified repository from
  `classify.rules`, prints them, and only records them with `--apply`.
- `octoform properties sync`: creates or updates the custom property that
  stores the type and records the declared values. Its allowed values are the
  keys of `types`, so there is no second list to fall out of step. It writes
  only what differs, which is what makes a second run a no-op.
- A scheduled, audit-only workflow, with `.github/octoform-audit.yml` as the
  configuration it runs. It never calls `apply`: a scheduled job that mutates
  repositories turns one bad commit into a fleet-wide change nobody watched.
- The version branch scheme (`vMAJOR.x`) this project prescribes now applies
  to this project. `v0.x` is the default branch, and `SECURITY.md` states the
  whole policy explicitly rather than deferring it to 1.0.
- A full reference for every configuration key and command, alongside the
  concepts the rest depends on. This historical documentation is preserved in
  the immutable Octoform 0.3.1 documentation.

### Fixed

- `release.yml` decided the npm dist-tag after publishing, which cannot work:
  the credential npm exchanges for the OIDC token is scoped to that one
  publish call, so the follow-up `npm dist-tag add` gets a 401. The tag is now
  computed before publishing and passed to `npm publish --tag`.
- `ci.yml` skipped its entire test matrix on a manual tag push. A reusable
  workflow inherits the caller's event, so `github.event_name` was still
  `push` and the gate `release.yml` depends on ran nothing at all.
- `octoform --help` exited 2. Asking for help is not a usage error, and a
  release job running it as a smoke test — or any script checking the exit
  code — is right to treat a non-zero as failure. Running with no command at
  all still exits 2, because there the usage text really is an error message.
  Never caught before because 0.1.0 was published by hand, so the step that
  runs it had never actually executed.
- The CLI ran a stale build without saying so. `bin/octoform.js` executes
  `dist/`, so a failed or forgotten `npm run build` meant the previous build
  kept running — and its failure mode is quietly doing less than you asked
  for, which reads as the tool ignoring a policy rather than as a stale
  build. It now refuses to start when `src/` is newer than `dist/`, and only
  checks that when `src/` is present, since an installed package has none.

### Changed

- `files[].from` resolves against the file that declares it rather than the
  working directory, so an imported preset finds the files sitting next to it.

## [0.1.0] - 2026-08-09

First published version.

### Added

- `octoform audit`: read-only inventory of an owner's repositories, their
  recorded type, and configurable findings (missing type, missing
  description or topics on public repositories, topics over a limit).
- `octoform plan`: read-only diff between the declared configuration and each
  repository's actual settings (features, merge options, security settings,
  description and topics), with `--repo` and `--type` filters. Anything that
  cannot be applied is reported as blocked with the reason, never dropped in
  silence — an unimplemented policy, a value this GitHub plan does not
  expose, or a ruleset on a private repository the plan would not enforce.
- `octoform apply`: shows the same diff `plan` would, asks for confirmation
  (`--yes` to skip it), and calls the GitHub API. Applies everything `plan`
  diffs today — grouped so that, for instance, five repository-settings
  changes cost one API call, not five — and reports each change as applied
  or failed with the reason; a failure in one group never stops the others
  from being attempted.
- Support for personal GitHub accounts, not just organisations: `owner` in
  the configuration is resolved against the API rather than assumed, so the
  same file format and commands work identically for an organisation's fleet
  or for one person's own repositories.
- `imports`: split a configuration across several files and fold them back
  together, most general first, so a set of type presets can be shared
  across unrelated owners.
- Tri-state configuration model (`true` / `false` / omitted) with precedence
  `defaults` -> `types.<type>` -> `repos.<name>`, resolved key by key.
- Programmatic entry point (`import ... from '@hector21/octoform'`) alongside
  the CLI.

### Known limitations

- Rulesets, environments, default-branch renaming and file seeding are part
  of the configuration model and show up in `audit`/`plan`, but `apply`
  cannot act on any of them yet.
- `security.automated_security_fixes` and
  `security.private_vulnerability_reporting` are declared in the model but
  not implemented.
- `features.discussions` cannot be applied over the REST API: GitHub has no
  `has_discussions` field on `repos/update`, and no dedicated endpoint
  either.
- Organisation-wide rulesets need a paid GitHub plan, and rulesets are only
  enforced on private repositories on paid plans, on both organisation and
  personal accounts. octoform detects this and skips those policies with an
  explicit message instead of creating a rule that quietly does nothing.
