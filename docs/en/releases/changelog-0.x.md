---
title: Changelog of 0.x
description: What changed in each version of Octoform 0.x, from 0.3.0 to 0.9.1. These versions get no more fixes.
---

These versions [get no more fixes](compatibility.md#older-versions). The entries stay here to help you update from them.
Newer changes are in the [changelog of `1.x`](changelog.md).

<a id="091-2026-12-25"></a>
## 0.9.1 — 2026-12-25

**Applies from:** `0.9.1`  
**Compatibility:** configurations, commands and output are the same as in `0.9.0`.

A security fix for Windows, and a fix for listings that could read as empty. Update to it from any earlier
version.

### Security

- **On Windows, [`config migrate --write`](../commands/config.md#config-migrate) runs the `git` found in `PATH`.**
  Before, a `git.exe` in the folder of the configuration could run in its place. If you ran the command on
  files that somebody else gave you, check that they had no such program beside them.

### Fixed

- **A page that GitHub sends empty is never an empty list.** A read whose answer arrives without its body is
  repeated, and then fails. Before, repositories or property values could be missing from a plan without a
  word.

The [0.9.1 application Release][release-091] contains the package evidence and
[SHA-256 manifest][checksums-091].

<a id="090-2026-12-25"></a>
## 0.9.0 — 2026-12-25

**Applies from:** `0.9.0`  
**Compatibility:** a configuration with a value of the wrong type no longer loads. Any other keeps its
meaning.

A command that changes one setting in the configuration file and on GitHub.

### Before upgrading

- **Check the configuration.** Run `octoform config validate` with the new version. Values with the wrong
  type, such as `'true'` or `yes` for a boolean, and numbers that GitHub does not accept, are refused. The
  [update guide](updating-0.x.md#updating-to-090) lists them.

### Added

- [`octoform edit`](../commands/edit.md) sets one setting of a repository or an organization, or stops managing it.
  It has commands of its own for teams, roles, access, properties and rulesets.
- `octoform --version` prints the version.

### Changed

- **Fewer requests.** A run asks GitHub up to 11 times for each repository. It was 16.
- **A spent request limit stops the run.** `plan` names the repositories it could not read, and `apply`
  writes nothing more. Before, every request that was left failed on its own.

<a id="fixed_1"></a>
### Fixed

- Renaming the default branch to a name listed in `ensure_branches` no longer plans to create that branch
  too.
- What needs a branch that is blocked, such as its protection or its Pages site, is blocked with it.
- A repository value for a property that is declared `absent` is reported as blocked.

The [0.9.0 application Release][release-090] contains the package evidence and
[SHA-256 manifest][checksums-090].

<a id="081-2026-12-25"></a>
## 0.8.1 — 2026-12-25

**Applies from:** `0.8.1`  
**Compatibility:** a valid configuration means the same as in `0.8.0`.

A security fix. Update to it from any earlier version.

<a id="security_1"></a>
### Security

- **No message repeats the text of a configuration file.** When a YAML file had a mistake, the error or the
  warning could show the whole line: a token written in it by accident, or characters that change what the
  terminal displays. If that happened in a job whose log others can read, revoke the token.
- More characters that cannot be seen are escaped when they are printed.

<a id="fixed_2"></a>
### Fixed

- An unknown YAML tag is reported as a warning of the run, with the code
  [`config.yaml-warning`](../reference/codes.md).

The [0.8.1 application Release][release-081] contains the package evidence and
[SHA-256 manifest][checksums-081].

<a id="080-2026-12-25"></a>
## 0.8.0 — 2026-12-25

**Applies from:** `0.8.0`  
**Compatibility:** configuration files of `0.7` keep working and plan the same changes. Scripts that
use the `members` commands may need one more option.

Actions that happen once, such as running a workflow, and the settings of Copilot code review.

<a id="before-upgrading_1"></a>
### Before upgrading

- **The `members` commands act on one account.** Name it with `--owner` when the configuration
  declares several.
- **`members remove` and `members convert` are destructive.** You confirm them with the login of
  the account, and `--yes` needs `--allow-destructive`.

<a id="added_1"></a>
### Added

- [Operations](../commands/ops.md): `octoform ops` acts once on a workflow, a run, a runner, a
  webhook delivery, an interaction limit or a member. They are never part of a plan.
- [`octoform inspect apps`](../commands/inspect.md#inspect-apps): the GitHub Apps installed in the
  organization.
- [Codespaces secrets](../configuration/secrets.md) of a repository and of an organization.
- [Copilot code review](../configuration/copilot.md) settings of a repository and of an
  organization.
- The [pull request cap](../configuration/interactions.md): how many open pull requests one person
  can have.

<a id="fixed_3"></a>
### Fixed

- An unknown option is reported without the value written after its `=`.
- Characters that change the direction of the text, or that cannot be seen, are escaped when they
  are printed.
- More shapes of GitHub token are recognized in a configuration, which then does not load.

The [0.8.0 application Release][release-080] contains the package evidence and
[SHA-256 manifest][checksums-080].

<a id="070-2026-12-25"></a>
## 0.7.0 — 2026-12-25

**Applies from:** `0.7.0`  
**Compatibility:** configuration files of `0.6` keep working and plan the same changes. Only a
plan saved by `0.6` has to be made again.

Secrets, webhooks, GitHub Pages and the security settings of a whole organization.

<a id="added_2"></a>
### Added

- [Secrets](../configuration/secrets.md) of repositories, environments, organizations and
  Dependabot. The configuration names an environment variable, never the value, and
  `updated_since` sends the value again.
- [Dependabot access](../configuration/dependabot.md): which private repositories of an
  organization it may read.
- [Webhooks](../configuration/webhooks.md) of a repository and of an organization.
- [Autolinks](../configuration/autolinks.md) and [deploy keys](../configuration/deploy-keys.md).
- [GitHub Pages](../configuration/pages.md): how the site is built, its domain and HTTPS.
- [Options of the CodeQL default setup](../configuration/security-settings.md#options-of-the-codeql-default-setup),
  more secret scanning settings, and who approves a bypass of push protection.
- [Organization security settings](../configuration/organization-security.md): security
  configurations, immutable releases and push protection patterns.
- The risk level [`cost`](../commands/plan.md), for a change that can use paid licenses. Applying
  it needs the same authorization as a destructive change.

<a id="changed_1"></a>
### Changed

- **Breaking:** opening an environment from `deploy_from: protected_branches` to `any` is
  destructive, as opening it from a list of branches already was.
- Making a public repository private is `cost` when `code_security` or `advanced_security` is on
  or declared.
- [Making a repository public](../configuration/repository-settings.md#visibility) no longer waits
  for the variables of its environments. Its Pages site and more security settings come after it.

The [0.7.0 application Release][release-070] contains the package evidence and
[SHA-256 manifest][checksums-070].

<a id="060-2026-12-25"></a>
## 0.6.0 — 2026-12-25

**Applies from:** `0.6.0`  
**Compatibility:** configuration files keep working. Node.js 22, the JSON output and
unattended runs that remove something need attention — read **Before upgrading** first.

GitHub Actions settings, complete environments, GitHub App tokens and a stable JSON
output for every command.

<a id="before-upgrading_2"></a>
### Before upgrading

- **Node.js 22 or newer is required.**
- **`--yes` no longer authorizes destructive changes.** Add
  [`--allow-destructive`](../commands/apply.md#destructive-changes) where they are meant.
- **Making a repository public is a [destructive change](../configuration/repository-settings.md#visibility).**
  An unattended run needs `--allow-destructive` for it.
- **`imports` reads only `.yml`, `.yaml` and `.json` files.**
- **`classify --apply` and `properties sync` ask first.** Unattended runs need `--yes`.
- **The JSON output has a new shape.** See
  [how to move a script](updating-0.x.md#scripts-that-read-the-json-output).
- **An environment without `reviewers` keeps the stored ones.** `reviewers: []` removes
  them.
- **An option or a word that a command does not use is an error**, and so is a list that names one entry
  twice.

The [update procedure](updating-0.x.md#updating-to-060) has the complete list.

<a id="added_3"></a>
### Added

- [Actions settings of a repository](../configuration/actions.md) and
  [of an organization](../configuration/organization-actions.md): what may run, the workflow
  token, forks, retention, the OpenID Connect subject, runner groups and variables.
- [Environments](../configuration/environments.md): team reviewers, wait time, deployment
  branches and tags, protection apps, variables and removal.
- Every command works with the token of a [GitHub App](../automation/github-app.md).
- `--format json` works with [every command](../commands/execution-contract.md#json-output),
  with a stable [code](../reference/codes.md) on each error, warning and blocked change.
- `apply` counts the changes by risk and marks the ones that matter.
- Reads are repeated after a network failure, and a short rate limit is waited out. A
  change is never sent again after such a failure, because it may have taken effect.

<a id="changed_2"></a>
### Changed

- A blocked change says why something could not be read.
- A planned file shows its size and digest, and a saved plan is refused if the file changes.
- A saved plan is written whole, and only its owner can read it.
- Removing a team, a role or an `admin` grant is blocked when it would lock out the account
  that runs Octoform, also when that account has the access through a team.
- Requests use GitHub's REST API version `2026-03-10`.
- A repository becomes public only after its planned rulesets, branch protection, access and
  environments. If one of them fails, it stays private.
- Turning off a [security setting](../configuration/security-settings.md) is `sensitive`.

<a id="fixed_4"></a>
### Fixed

- Text that comes from GitHub or from the configuration cannot act on the terminal.
- An organization role held only through a team is no longer planned for revocation from
  the person.
- `apply <name>` no longer applies to every repository. A word that a command does not take is
  an error. Use [`--repo`](../commands/index.md#narrowing-a-run) for one repository.
- A team that reaches a repository through an organization role is no longer planned for removal
  on every run. The change is [blocked with the reason](../configuration/access.md#access-that-does-not-come-from-the-repository).
- A label, environment or role that differs only in case is the same one, as on GitHub.
- Rulesets, team access, files and branch protection wait for the property, team or branch
  that the same run creates.
- `permissions.json` states the permissions GitHub's own data lists. Tokens built from the
  previous file were refused in some operations.
- `apply --plan` checks the classic scopes of the token before it starts, as `apply` does.
  It and `inspect capabilities` also warn when few API requests remain.

<a id="security_2"></a>
### Security

- A [seed file](../configuration/files.md) has to be a regular file inside the folder of its
  configuration, also when links are followed, and outside `.git`. Before, a link could
  publish any file the run could read.
- `apply --plan` refuses a file from which a change that another one waits for was removed,
  or that holds a change or an account twice.
- `apply --plan` shows which configuration the plan uses, and
  [`--config`](../commands/apply.md#pin-the-configuration) refuses any other.
- A token with a space, a line break or a control character inside is refused and never
  printed.
- The name of a repository that was renamed or transferred is blocked instead of being
  followed to the other repository.
- The `repository` of a [required workflow](../configuration/ruleset-rules.md) has to be
  `owner/name`. A name alone could reach the repository of somebody else.

The [0.6.0 application Release][release-060] contains the package evidence and
[SHA-256 manifest][checksums-060].

<a id="052-2026-12-24"></a>
## 0.5.2 — 2026-12-24

**Applies from:** `0.5.2`  
**Compatibility:** existing configuration files keep working. A run that names
nobody in an authoritative list exits `4` instead of ignoring it — read
**Before upgrading** first.

A corrective release for organizations. Upgrade if a configuration gives an
organization role to teams with `authoritative: true`.

<a id="before-upgrading_3"></a>
### Before upgrading

- **An authoritative list that names nobody is now blocked**, on a
  [team](../configuration/teams.md#authoritative-and-its-two-guards) and on a
  [role](../configuration/roles.md#authoritative-and-its-two-guards). A job
  that exited `0` can exit `4`.
- **An authoritative role that lists only `teams` can now be blocked.** Add the
  account the run uses to `users` if it holds the role directly.
- **A plan saved by `0.5.1` is
  [refused](../commands/apply.md#applying-a-saved-plan).** Plan again with the
  new version.

The [update procedure](updating-0.x.md#updating-to-052) says who needs this release
and how an unchanged plan can differ.

<a id="fixed-authoritative-teams-and-roles"></a>
### Fixed — authoritative teams and roles

- An [authoritative role](../configuration/roles.md#authoritative-and-its-two-guards)
  that lists only `teams` no longer revokes the role from the account the run
  is authenticated as. When that account holds the role directly, the role is
  reported as blocked. Add the account to `users` to apply the rest.
- Correction to `0.5.1`: with the account behind the token unknown, an
  authoritative role could still be revoked from teams. Those revocations are
  now blocked, as the ones from users already were.
- An authoritative role or team membership that names nobody is reported as
  blocked, and the run exits `4`. It used to be ignored without a word.

<a id="fixed-planning"></a>
### Fixed — planning

- A value declared at its default no longer plans a change on every run. On
  [rulesets](../configuration/ruleset-rules.md#rules), that is a pattern rule
  with `negate: false` or an empty `name`, a key of a rule that is switched
  off, and a partly declared `copilot_code_review`.
- The same goes for a
  [classic branch protection](../configuration/branch-protection.md#what-an-update-keeps)
  setting the write does not send, an empty `bypass_pull_request_allowances`,
  and `values_editable_by: org_actors` on a
  [custom property](../configuration/custom-properties.md) that stores no
  editors.
- A ruleset blocked over a
  [bypass actor](../configuration/ruleset-rules.md#names-are-resolved-while-reading)
  names the actors the policy declared instead of only their kinds.

The [0.5.2 application Release][release-052] contains the package evidence and
[SHA-256 manifest][checksums-052].

<a id="051-2026-12-24"></a>
## 0.5.1 — 2026-12-24

**Applies from:** `0.5.1`  
**Compatibility:** existing configuration files keep working, unless two
entries of the same map differ only in case, which is now an error. An unchanged
file can plan changes it did not plan before, and some exit codes and JSON
shapes changed — read **Before upgrading** first.

A corrective release. What `0.5.0` announced for organizations now takes
effect, a saved plan applies exactly what it recorded, and an update no longer
loses settings the policy does not mention.

<a id="before-upgrading_4"></a>
### Before upgrading

- **The [`organization` block](../configuration/organization.md) now takes
  effect.** `0.5.0` validated it and then dropped it before planning, wherever
  it was written. A configuration that already declares one can plan
  organization changes for the first time.
- **Inherited `access` and `properties` now
  [combine key by key](../configuration/document-composition.md#how-layers-combine)**
  across `defaults`, `types`, `repos`, named policies and imports. A repository
  that added one grant used to lose every grant it inherited, so inherited
  grants and values can appear in the next plan.
- **An [empty block](../configuration/document-composition.md#empty-is-not-null)
  says nothing** instead of canceling what it inherits, which can also bring
  inherited settings back into the plan.
- **A plan saved by `0.5.0` is
  [refused](../commands/apply.md#applying-a-saved-plan).** Plan again with the
  new version.

Run `octoform plan` and read every change before the first apply. The
[update procedure](updating.md) has the steps.

<a id="fixed-configuration"></a>
### Fixed — configuration

- An owner declared with nothing under it no longer ends the run with a
  `TypeError`, and a key such as `constructor` is reported as unknown.
- [Logins, owners, team slugs and repository names](../configuration/selection-and-precedence.md#names-and-letter-case)
  match in any case, as they do on GitHub. A team member written in another
  case used to be planned as one addition and one removal.
- [`config migrate`](../commands/config.md#config-migrate) moves `organization`
  under its owner with the other owner-level keys.

<a id="fixed-what-an-update-keeps"></a>
### Fixed — what an update keeps

- [Updating a ruleset](../configuration/ruleset-rules.md#what-an-update-keeps)
  keeps its stored `enforcement` and ref exclusions when the policy declares
  neither, and the rule parameters Octoform does not model. It could turn on a
  disabled ruleset.
- A required status check keeps the application it is bound to, on rulesets and
  on [classic branch protection](../configuration/branch-protection.md).
- Writing a text [custom property](../configuration/custom-properties.md) keeps
  its `regex`.
- Changing the reviewers of an
  [environment](../configuration/environments.md) keeps its wait timer, its
  self-review setting and its branch policy. The change is blocked when they
  cannot be read.
- A planned update of a ruleset or a protected branch describes what will be
  stored. Kept settings looked removed.

<a id="fixed-planning-and-applying"></a>
### Fixed — planning and applying

- [`apply --plan`](../commands/apply.md#applying-a-saved-plan) applies the
  whole file. Organization changes and property values used to be left out
  without a word, and repository rulesets failed.
- `apply --plan` reads GitHub again before writing. When a saved change is no
  longer what a new plan would produce, nothing is applied for any owner. It
  also refuses a file that names an owner the configuration does not declare.
- [`plan --out`](../commands/plan.md#saving-a-plan) saves nothing when an owner
  cannot be planned, and names the repositories it could not read.
- Every planned change ends with an outcome, and a ruleset that names somebody
  whose id is unknown is failed rather than sent without them.
- After a [repository rename](../configuration/repository-settings.md#the-four-guarded-changes),
  the rest of its changes use the new name. A team declared with `rename_from`
  has its members read under the slug it still has.
- Repository rulesets and environments are read across every page. One past the
  first page used to be planned as new.
- A failed read is no longer taken for an absent one: it is reported as could
  not be read, and nothing is planned from it.
- [`classify --apply`](../commands/classify.md) writes nothing when the current
  property values cannot be read, and leaves out a repository when a file its
  rules need cannot be read.

<a id="fixed-running-the-command-line"></a>
### Fixed — running the command line

- [Exit codes](../commands/execution-contract.md#exit-codes) follow their
  published meaning. An unexpected error exits `5` instead of `1`, invalid YAML
  exits `2`, and `apply` no longer exits `0` when it could not read a
  repository.
- With [`--format json`](../commands/execution-contract.md#json-output),
  standard output is exactly one JSON document. For several owners `data` is a
  list with one entry each, including the owners that failed.
- [`--fail-fast`](../commands/index.md#stopping-at-the-first-failure) stops
  after an owner whose changes failed, not only after one that could not be
  reached, and names the owners it did not run.
- [`audit`](../commands/audit.md) honors `--repo`.
- `audit`, `plan`, `classify` without `--apply` and `inspect members` run with
  [a token that has no user behind it](../getting-started/authentication.md#tokens-of-a-github-app),
  such as the one GitHub Actions provides.
- A confirmation prompt whose input ends without an answer counts as a no
  instead of waiting forever.

<a id="changed_3"></a>
### Changed

- `--owner`, `--repo` and `--type` are refused together with `apply --plan`,
  where they used to be ignored.
- A run [narrowed by `--repo` or `--type`](../commands/index.md#narrowing-a-run)
  leaves organization changes out and says so. An organization is planned even
  when no repository matches.
- What could not be read exits `4` in `plan`, `apply`, `audit` and `classify`.
  A token refused for one owner exits `3`. When owners end differently, the
  most severe status wins: `5`, `3`, `2`, `4`, `1`, `0`.
- A `--repo` that does not exist, a `--type` the configuration never mentions,
  and `--format json` on a command without JSON output exit `2`.
- `plan`, `apply` and `audit` report archived repositories as skipped. `plan`
  no longer reads one unless its policy unarchives it.
- Two entries of the same map that differ only in case, such as the owners
  `Acme` and `acme`, are a configuration error that names both.
- When the account behind the token is unknown, Octoform blocks
  [whatever could remove the last way back in](../security/index.md). Lowering
  the admin access of the account it runs as is blocked, as removing it already
  was.
- Several [library types and return values](../reference/index.md#what-changed-in-051)
  changed.
- The reviewed [GitHub API surface](../reference/github-api-surface.md) moves to
  the REST description of 2026-12-22 and the GraphQL mutations of 2026-12-24:
  1,428 operations, 91 of them new. Nothing Octoform calls was removed.

The [0.5.1 application Release][release-051] contains the package evidence and
[SHA-256 manifest][checksums-051].

<a id="050-2026-08-16"></a>
## 0.5.0 — 2026-08-16

**Applies from:** `0.5.0`  
**Compatibility:** every existing configuration file keeps working. Two
exported shapes moved, and several fixes change what a run does to a file you
have not edited — see **Changed** and **Fixed**.

Octoform now governs the account above the repositories as well as the
repositories themselves, and finishes the repository surface it had started.

<a id="added-the-organization-itself"></a>
### Added — the organization itself

- An [`organization` block](../configuration/organization.md), planned and
  applied like any other change rather than through a command of its own. Its
  profile, and what members may do without being asked: the base permission,
  what they may create, forking, Pages, web commit sign-off, deploy keys and
  projects.
- The base permission and the creation switches are reported as `sensitive`,
  because they reach every repository the organization owns including ones no
  policy names. The organization is applied before any repository, so a lowered
  floor is never briefly wider than the file asks for.
- [Custom property definitions](../configuration/custom-properties.md) under
  `organization.properties`. The write endpoint replaces rather than patches,
  so the current definition is read first and every field the configuration is
  silent about is carried forward.
- [Organization rulesets](../configuration/organization-rulesets.md) under
  `organization.rulesets`: the same rules a repository can carry, aimed at
  repositories selected by name or by custom property value. Every one is
  `sensitive`.
- [Teams](../configuration/teams.md) under `organization.teams`, keyed by slug,
  with nesting. A child team waits for a parent the same run is creating, and
  is blocked rather than attempted when that creation fails.
- Team membership under `organization.teams.<slug>.membership`: additive unless
  the block says `authoritative`, and a pending invitation counts as somebody
  already asked.
- [Organization role assignment](../configuration/roles.md) under
  `organization.roles`, granting and revoking a role for users and teams.
- [`octoform inspect members`](../commands/members.md): owners, members,
  outside collaborators, waiting and failed invitations, and which people the
  configuration names are in no part of the organization.
- [`octoform members invite`, `remove` and `convert`](../commands/members.md):
  one login per invocation, each saying what it will do and asking first.

<a id="added-the-repository-surface-completed"></a>
### Added — the repository surface, completed

- Every [ruleset rule type, target and condition](../configuration/ruleset-rules.md),
  modeled as one table that reading, writing and comparison are all derived
  from.
- [Ruleset bypass actors](../configuration/ruleset-rules.md#bypass-actors) —
  users, teams, apps, repository roles, deploy keys and organization admins —
  resolved by name while reading, so an unknown name is a blocked line in the
  plan rather than an exception thrown mid-apply.
- [Classic branch protection](../configuration/branch-protection.md) under
  `branch_protection`. A branch governed by both protection and a ruleset
  blocks on both sides.
- [`access.users` and `access.teams`](../configuration/access.md), with pending
  invitations read so a grant to somebody who is not a collaborator yet is not
  re-sent on every run. Revocation is spelled `none`.
- [Labels, milestones](../configuration/collections.md) and repository custom
  property values, with `rename_from` and `mode: absent`.
- [`repo.visibility`, `repo.archived`, `repo.template` and repository rename](../configuration/repository-settings.md#the-four-guarded-changes).
  Unarchiving is sent first and everything waits for it; archiving is sent last
  and only if everything else succeeded.
- The [four repository settings only GraphQL exposes](../configuration/repository-settings.md#settings-that-only-graphql-exposes).
  `features.discussions` is now changeable instead of permanently blocked.
- Merge message defaults and `security.immutable_releases`.
- A [warning](../configuration/security-settings.md#codeql-setup-boundary) when
  `security.code_scanning_default_setup` would disable a workflow that uploads
  code scanning results, which GitHub refuses without either side reporting a
  failure.
- A [resource dependency graph](../architecture/behavior/owner-reconciliation.md):
  apply order comes from the graph rather than from the order the steps happen
  to be written in, and a dependent whose prerequisite failed is blocked rather
  than attempted.
- [`octoform inspect capabilities --repo <name>`](../commands/inspect.md#one-repository-at-a-time).
- A [GraphQL transport](../architecture/software/container-view.md#two-transports-one-vocabulary),
  normalized against the REST one.

<a id="changed_4"></a>
### Changed

- **`Change.repo` is now optional.** An organization setting has no repository
  to name. Programmatic callers that read `change.repo` as a string have to
  handle its absence.
- **`planOrganization`, `setPropertyValues` and `putPropertySchema` take
  different arguments.**
- `classify --apply` and `properties sync` send thirty repositories per
  request. Neither did, and exceeding that limit is the ordinary case for an
  organization large enough to want either command.

<a id="fixed_5"></a>
### Fixed

- **`properties sync` no longer clears the fields it says nothing about.** It
  sent the allowed values alone, which on a property that already existed reset
  its description, its default value and who may edit it — every run, silently.
- **Updating a ruleset no longer deletes the rules Octoform does not model, or
  the ones the policy does not mention.** The update replaces the whole rule
  list, and what was not sent back was being removed with nothing in the plan
  to say so.
- **An undeclared ruleset key is no longer treated as a demand for GitHub's
  default**, which made every run offer to strip approvals and protections
  nobody had asked about.
- Two different lists of objects of the same length no longer compare as
  identical when a ruleset is compared.
- A seeded file is read as bytes, so a file that is not valid UTF-8 text is no
  longer corrupted, and its existence is checked on the branch it would be
  created on rather than on the default branch.
- The topics, PUT/DELETE toggle, code scanning and branch rename steps record
  their failures, so anything depending on them is blocked instead of
  attempted.
- [`config migrate`](../commands/config.md) moves a `repos` block at an
  imported file's root under the account the root file declares, instead of
  refusing the whole migration.

The [0.5.0 application Release][release-050] contains the package evidence and
[SHA-256 manifest][checksums-050].

<a id="041-2026-08-15"></a>
## 0.4.1 — 2026-08-15

**Applies from:** `0.4.1`  
**Compatibility:** no exit class, schema, or exported signature moved. Every
change is a fix to what a command reports or refuses.

These came from running `0.4.0` against real multi-account configurations
rather than against fixtures.

<a id="fixed_6"></a>
### Fixed

- [`config migrate`](../commands/config.md) no longer produces a configuration
  that fails to load. It converted the root file's `owner` to `owners` while
  leaving a `repos` block at the root of an imported file, which is accepted
  beside `owner` and rejected beside `owners`. It now stops, names the files
  that have to move first, and writes nothing.
- A setting whose current value could not be read is explained from what was
  observed rather than from a guessed commercial plan. Where repository
  visibility settles the question, the reason names it.
- A [plan](../commands/plan.md#reading-the-summary) states how many
  repositories carry blocked work, instead of leaving those that also have
  changes counted only as changed.

<a id="added_4"></a>
### Added

- `PlanSummary` gains `blockedRepositories`: repositories with at least one
  blocked change, whether or not they also changed.

<a id="040-2026-08-15"></a>
## 0.4.0 — 2026-08-15

**Applies from:** `0.4.0`  
**Compatibility:** every existing configuration file keeps its exact meaning
and produces the same plans. Two contracts changed — see **Changed** below.

<a id="added_5"></a>
### Added

- One configuration can describe several GitHub accounts. A root `owners`
  mapping keyed by login replaces one file per account, and the root of the
  file holds whatever those accounts share.
- A root `version` field states the configuration contract a file is written
  against. `1` is the only accepted value, required whenever `owners` is used.
- A root `policies` mapping declares named, reusable policy fragments that any
  layer folds in before its own keys.
- `--owner <login>`, repeatable, narrows a run to the named accounts and
  rejects a login the configuration does not declare. `--repo` accepts a
  qualified `owner/name`.
- `--strict` fails a run when a declaration does not apply to the account that
  declared it.
- [`octoform config validate`](../commands/config.md) and
  [`octoform config migrate`](../commands/config.md), both offline.
- [`octoform inspect config`](../commands/inspect.md) and
  [`octoform inspect capabilities`](../commands/inspect.md).
- Capability answers carry status, reason, source, and observation time
  instead of a bare boolean, so an opaque `404` no longer reads the same as a
  confirmed denial.
- Owner discovery resolves an account's kind and GitHub's numeric identity for
  it, which is the identity that survives a rename.
- `--concurrency <n>` bounds repositories worked on at once per account, and a
  failure in one account no longer aborts the rest; `--fail-fast` opts back
  into stopping at the first failure.
- [`plan --out`](../commands/plan.md#saving-a-plan) saves a versioned plan and
  [`apply --plan`](../commands/apply.md#applying-a-saved-plan) performs
  exactly that plan or refuses with a named reason.
- `--format json` wraps output in a versioned envelope on `plan` and both
  `inspect` commands.
- The pinned REST API version is now sent on every request.

<a id="changed_5"></a>
### Changed

- **Exit codes are a frozen set of six classes.** `audit` now exits `1` when
  it reports findings rather than `0`, and `apply` follows the same classes. A
  pipeline that tested for success without inspecting the code will now fail
  on drift, which is the intended behavior. See the
  [execution contract](../commands/execution-contract.md#exit-codes).
- **The programmatic API changed.** `loadConfig` returns a resolved
  configuration holding one scope per owner, so `config.owner` becomes
  `config.owners[n].owner`; `planRepo` takes the account as its first
  argument; and `PlanOptions.rulesetCapability` replaces
  `rulesetsEnforcedOnPrivate`. Configuration files are unaffected.

<a id="security_3"></a>
### Security

- Credentials come from an explicit token or token provider, then
  `GITHUB_TOKEN`, then `GH_TOKEN`, and nowhere else. A credential-shaped value
  in a configuration file is rejected when it loads, naming the YAML path
  without echoing the value.
- A declared owner is checked against GitHub's own login format, so one
  carrying a path separator, a control character, or a homoglyph fails with
  the reason instead of an opaque `404` mid-run.
- Control characters in anything read from GitHub — repository names,
  descriptions, topics, property values, API errors — are escaped before being
  printed, so a crafted value cannot rewrite the report or imitate the
  confirmation prompt.

<a id="032-2026-08-14"></a>
## 0.3.2 — 2026-08-14

**Applies from:** `0.3.2`  
**Compatibility:** maintenance-only; no configuration, CLI, public API,
capability, permission, or plan/apply migration.

<a id="changed_6"></a>
### Changed

- Unified deterministic formatting, verification, generated-reference, test,
  build, and packed-package checks.
- Hardened pull-request and release workflows with pinned actions, explicit
  permissions, timeouts, concurrency, and Node.js 20, 22, and 24 coverage.
- Added dependency review, CodeQL, secret-scanning verification, and scheduled
  read-only REST/GraphQL contract-drift detection.
- Enforced valid TSDoc for authored production and tooling comments.
- Published deterministic TypeDoc, configuration-schema, CLI, capability,
  permission, GitHub API, and SHA-256 release artifacts.
- Moved maintained product guidance to this dedicated documentation site.

The [0.3.2 application Release][release-032] contains the package evidence and
[SHA-256 manifest][checksums-032].

<a id="031-2026-08-12"></a>
## 0.3.1 — 2026-08-12

**Applies from:** `0.3.1`

<a id="fixed_7"></a>
### Fixed

- Private repositories owned by personal accounts no longer have repository
  rulesets blocked solely because organization-wide rulesets are unavailable.
  Planning probes capability for the repository and current token without
  hard-coding commercial plan names.

See [Branches and rulesets](../configuration/branches-and-rulesets.md) for the
operational boundary and [the 0.3.1 Release][release-031] for the immutable
application record.

<a id="030-2026-08-10"></a>
## 0.3.0 — 2026-08-10

**Applies from:** `0.3.0`

<a id="added_6"></a>
### Added

- Existing environment reviewers can be reconciled; a team reviewer remains a
  blocked operation because the `0.3` model resolves declared reviewers as
  users.
- The domain model documents declared policy, observed repository state, and
  planned changes.

<a id="changed_7"></a>
### Changed

- `RepoStructure.environments` changed from `string[]` to
  `ExistingEnvironment[]`. This affects direct programmatic consumers of
  `getRepoDetail`; the CLI and YAML configuration remain compatible.

See [the 0.3.0 Release][release-030] for the immutable application record.

[checksums-032]: https://github.com/hector-ae21/octoform/releases/download/v0.3.2/SHA256SUMS
[checksums-052]: https://github.com/hector-ae21/octoform/releases/download/v0.5.2/SHA256SUMS
[checksums-090]: https://github.com/hector-ae21/octoform/releases/download/v0.9.0/SHA256SUMS
[checksums-081]: https://github.com/hector-ae21/octoform/releases/download/v0.8.1/SHA256SUMS
[release-081]: https://github.com/hector-ae21/octoform/releases/tag/v0.8.1
[checksums-080]: https://github.com/hector-ae21/octoform/releases/download/v0.8.0/SHA256SUMS
[checksums-070]: https://github.com/hector-ae21/octoform/releases/download/v0.7.0/SHA256SUMS
[checksums-060]: https://github.com/hector-ae21/octoform/releases/download/v0.6.0/SHA256SUMS
[release-091]: https://github.com/hector-ae21/octoform/releases/tag/v0.9.1
[checksums-091]: https://github.com/hector-ae21/octoform/releases/download/v0.9.1/SHA256SUMS
[release-090]: https://github.com/hector-ae21/octoform/releases/tag/v0.9.0
[release-080]: https://github.com/hector-ae21/octoform/releases/tag/v0.8.0
[release-070]: https://github.com/hector-ae21/octoform/releases/tag/v0.7.0
[release-060]: https://github.com/hector-ae21/octoform/releases/tag/v0.6.0
[release-052]: https://github.com/hector-ae21/octoform/releases/tag/v0.5.2
[checksums-051]: https://github.com/hector-ae21/octoform/releases/download/v0.5.1/SHA256SUMS
[release-051]: https://github.com/hector-ae21/octoform/releases/tag/v0.5.1
[checksums-050]: https://github.com/hector-ae21/octoform/releases/download/v0.5.0/SHA256SUMS
[release-050]: https://github.com/hector-ae21/octoform/releases/tag/v0.5.0
[release-030]: https://github.com/hector-ae21/octoform/releases/tag/v0.3.0
[release-031]: https://github.com/hector-ae21/octoform/releases/tag/v0.3.1
[release-032]: https://github.com/hector-ae21/octoform/releases/tag/v0.3.2
