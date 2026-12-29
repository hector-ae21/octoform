# Octoform

[![npm version](https://img.shields.io/npm/v/%40hector21%2Foctoform.svg?logo=npm)](https://www.npmjs.com/package/@hector21/octoform)
[![CI](https://img.shields.io/github/actions/workflow/status/hector-ae21/octoform/ci.yml?branch=v1.x&logo=github&label=CI)](https://github.com/hector-ae21/octoform/actions/workflows/ci.yml)
[![Documentation](https://img.shields.io/badge/docs-versioned-59d5e0)](https://hector-ae21.github.io/octoform-docs/1.x/)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%20%7C%2024%20%7C%2026-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/en/about/previous-releases)

Declarative governance for GitHub organizations and repositories. Describe the
state you intend, review a deterministic plan, and apply only the changes you
approve.

Octoform works with organization-owned and personal repositories, and with the
organization itself — its profile, its member policies, its teams, its custom
properties and the rulesets it aims at the repositories it owns. It derives
availability from the authenticated owner, repository, token, and GitHub API
evidence instead of hard-coding commercial plan names.

[Read the documentation](https://hector-ae21.github.io/octoform-docs/1.x/)
· [Start safely](https://hector-ae21.github.io/octoform-docs/1.x/getting-started/)
· [Browse validated examples](https://hector-ae21.github.io/octoform-docs/1.x/examples/)

## Why Octoform

Repository templates affect future repositories, while policy drift accumulates
in repositories that already exist. Octoform reconciles those existing
repositories from an explicit YAML policy.

- **Review before mutation.** `audit` and `plan` are read-only. `apply` presents
  the plan and asks for confirmation before writing, and asks for more when the
  plan removes something.
- **Omission means unmanaged.** A setting that is absent from the policy is
  left untouched; `false` is an explicit desired value.
- **Uncertainty blocks changes.** An unreadable or unsupported setting is
  reported instead of guessed.
- **Owner-neutral configuration.** Project names, classifications, and policy
  decisions live in YAML, not in ecosystem-specific source code.
- **Capability from evidence.** Private repository rulesets and other gated
  features are decided from current GitHub behavior and token access.

## Supported scope

One configuration governs one or several GitHub accounts, personal or
organization, and supports:

| Area | Desired state |
| --- | --- |
| Repository | Features, merge methods and message defaults, metadata, topics, forking, visibility, template, archive state, and rename |
| Security | Vulnerability alerts, automated fixes, private reporting, secret scanning, code-scanning setup and AI scans, the Dependabot runner, immutable releases, and the security configurations of an organization |
| Branches | Default-branch rename, ensured branches, repository rulesets, and classic branch protection |
| Access | Direct collaborators and team grants, with revocation stated rather than inferred |
| Collections | Labels, milestones, and repository custom-property values |
| Environments | Creation and removal, user and team reviewers, self-review, wait time, deployment branches and tags, protection apps, variables, and secrets |
| Actions | Repository permissions and allowed actions, workflow token, access, fork pull requests, retention, cache limits, OIDC subject, variables, secrets, and the policies that say which events and people may run a workflow |
| Integrations | Webhooks, autolinks, deploy keys, GitHub Pages, and the secrets of Dependabot and Codespaces |
| Contributions | Copilot code review settings, and how many open pull requests one person can have |
| Files | Safe create-if-missing seeding without overwrite or deletion |
| Organization | Profile, member policies, custom-property definitions, organization rulesets targeted by repository name or property, and Actions permissions, runner groups, and variables |
| Teams | Creation, nesting, visibility, and who is on each one |
| Roles | Who holds each organization role, by users and by teams |
| People | Read-only inventory, and explicit one-person invite, removal and conversion |
| Operations | Explicit one-time actions on workflows, runs, self-hosted runners, webhook deliveries and interaction limits |
| Classification | Local rules for any owner and organization custom-property synchronization |

Organization membership is the one area that is deliberately not declarative.
An invitation is an act addressed to a person who is emailed about it, so it is
a command that asks first rather than a line in a file a schedule reconciles.
The same holds for every other operation: `apply` never performs one.

Unsupported, unavailable, and intentionally excluded operations remain visible
in the plan. See the
[capability boundary](https://hector-ae21.github.io/octoform-docs/1.x/reference/)
for the exact versioned contract and known limitations.

## Install

Install the scoped package globally; the executable remains `octoform`:

`npm install --global @hector21/octoform`

Node.js 22 or newer is required. Node.js 22, 24, and 26 are tested.

Besides the npm package, there are two ways to run Octoform without Node.js.

### Executable

Each [release](https://github.com/hector-ae21/octoform/releases) has one archive
for every system (`linux`, `macos`, `windows`) and processor (`x64`,
`arm64`), and a `SHA256SUMS` file to check it against. Unpack it and put
`octoform` in a folder of your `PATH`. The Windows and macOS executables are not
signed with a paid certificate, so the system may show a warning. The Linux ones
need glibc 2.28 or newer and `libstdc++` (GCC 5.1 or newer), as Debian 10, Ubuntu 20.04
and later have; on Alpine, use the image. The executables ignore `NODE_OPTIONS`;
`NODE_EXTRA_CA_CERTS` works as with the npm package.

### Container image

```bash
docker run --rm -v "$PWD:/work" -e GITHUB_TOKEN ghcr.io/hector-ae21/octoform plan
```

The same image is on Docker Hub as `hectorarrechea/octoform`. It runs as user
1000. To let `init`, `plan --out` or `edit` write a file in your folder on
Linux, add `--user "$(id -u):$(id -g)"`. Each `OCTOFORM_SECRET_` variable a
policy names has to be passed with its own `-e`. The image has no `git`, so
`config migrate --write` refuses there, because it cannot check the files for
uncommitted changes. Run `config migrate` without `--write` and save the printed
result.

In GitHub Actions, run the image from a step, after checking out the repository:

```yaml
- name: Plan
  env:
    GITHUB_TOKEN: ${{ secrets.OCTOFORM_TOKEN }}
  run: docker run --rm -v "$PWD:/work:ro" -e GITHUB_TOKEN ghcr.io/hector-ae21/octoform:1.6.0 plan
```

As with any other way of running it, the step fails with exit status `1` when
the plan finds changes.

## Safe quick start

If the account already has settings, `octoform init --owner your-account` writes
them down. It only reads GitHub, with the token described below, and the plan of
the file it writes is empty.

Or create `octoform.yml` with one deliberately narrow setting:

```yaml
owner: your-account

defaults:
  merge:
    delete_branch_on_merge: true
```

Provide a token through the process environment, then produce a read-only plan:

```bash
export GITHUB_TOKEN=...
octoform plan --config octoform.yml
```

For a fine-grained personal access token, select only the repositories and
permission families needed by the declared policy. Never put a token in the
YAML file.

Which token a command accepts depends on whether it writes:

| Command | Personal access token | Installation token (GitHub App, or Actions `GITHUB_TOKEN`) |
| --- | --- | --- |
| `config validate`, `config migrate`, `inspect config` | none needed | none needed |
| `init`, `plan`, `audit`, `classify`, `inspect capabilities`, `inspect members`, `inspect apps` | accepted | accepted |
| `plan --out`, `apply`, `apply --plan`, `edit` | accepted | accepted |
| `classify --apply`, `properties sync` | accepted | accepted |
| `members invite`, `members remove`, `members convert` | accepted | accepted, except removing or converting an owner |
| `ops` | accepted | accepted |

An installation token has no user behind it, so it acts as the bot account of
its app, such as `my-app[bot]`, and a saved plan records that login: a later
token of the same app can apply it. It can change only what the permissions of
the installation allow. An installation that covers only some repositories of an
account or organization does not give octoform the other private ones. A classic
token also has to carry the scopes a command asks for: `repo`, and `admin:org`
or `read:org` for organization work, or `admin:org_hook` for the webhook deliveries
of an organization.

Review every proposed and blocked operation. Apply only when the plan matches
your intent:

```bash
octoform apply --config octoform.yml
```

The apply command plans again, displays the result, and requests confirmation.
The listing counts normal, sensitive and destructive changes and marks the last
two. With destructive changes, type the owner login instead of `y`.

Use `--yes` only inside an independently protected automation boundary. It does
not authorize destructive changes: without `--allow-destructive`, nothing is
applied for an owner that has one, and the exit status is `4`. A saved plan is
refused whole: nothing in it is applied for any owner.
`--allow-destructive` without `--yes` asks the usual `y/N`.

`classify --apply` and `properties sync` also show what they would write and
ask first. A question that gets no answer is declined.

To see the plan of a policy in the pull request that changes it, use the
[Octoform Action](https://github.com/hector-ae21/octoform-action). It never applies
changes.

Continue with the complete
[installation](https://hector-ae21.github.io/octoform-docs/1.x/getting-started/installation/),
[authentication](https://hector-ae21.github.io/octoform-docs/1.x/getting-started/authentication/),
[first-plan](https://hector-ae21.github.io/octoform-docs/1.x/getting-started/first-plan/),
and [safe-apply](https://hector-ae21.github.io/octoform-docs/1.x/getting-started/safe-apply/)
guides.

## Configuration model

Policy is resolved key by key from the most general layer to the most specific:

```text
imports -> policies -> root defaults -> owner defaults -> types.<type> -> repos.<name>
```

A file names one account in `owner`, or several under `owners`, keyed by GitHub
login. The root of a multi-owner file holds what the accounts share, and each
entry states only what differs. Declaring both `owner` and `owners` is
rejected, because nothing would say which account the shared layer was written
for.

`policies` are named, reusable fragments that any layer folds in through its own
`policies` list, before that layer's own keys. Imports compose whole files the
same way. An imported file may omit the owner; the configuration being executed
must name one. Unknown keys, unresolved references, conflicting owners, and
import or policy cycles are all rejected, with the file and path that caused
them.

Declarations that only apply to organizations stay valid under a personal
account so a shared preset stays shareable; they are reported as not applicable.
Pass `--strict` to fail on them instead.

For complete field shapes, precedence, selectors, capability behavior, and
examples, use the versioned
[configuration reference](https://hector-ae21.github.io/octoform-docs/1.x/configuration/).

## Commands

| Command | Contract |
| --- | --- |
| `octoform init` | Read-only on GitHub. A new configuration that declares what an account already has |
| `octoform audit` | Read-only inventory and configurable findings |
| `octoform plan` | Read-only desired-state comparison with blocked-operation reasons |
| `octoform apply` | Confirmed mutation based on a freshly produced plan |
| `octoform edit set` | Confirmed change of one configuration key, in the file and then on GitHub |
| `octoform edit unset` | Confirmed removal of one configuration key, so that it is no longer managed there |
| `octoform edit team` | Confirmed `create`, `update` or `delete` of one team, and `add` or `remove` of a person |
| `octoform edit role` | Confirmed `grant` or `revoke` of an organization role |
| `octoform edit access` | Confirmed `grant` or `revoke` of access to one repository |
| `octoform edit property` | Confirmed `set` or `unset` of a value, and `define` or `delete` of a custom property |
| `octoform edit ruleset` | Confirmed `create` or `update` of one ruleset |
| `octoform classify` | Read-only type proposals, or confirmed organization-property writes with `--apply` |
| `octoform properties sync` | Confirmed synchronization of the organization custom-property schema and declared values |
| `octoform config validate` | Offline load and resolution report. Never contacts GitHub |
| `octoform config migrate` | Offline conversion from a single-owner file to the multi-owner shape |
| `octoform inspect config` | Offline. The fully resolved configuration for the selected owners, or with `--repo` the layer and file of each value of a repository |
| `octoform inspect capabilities` | Each selected owner's kind, identity, and what it supports |
| `octoform inspect members` | Read-only. Who is in the organization, and which people the configuration names are not |
| `octoform members invite` | Confirmed invitation of one person, who is emailed about it |
| `octoform members remove` | Confirmed removal of one person, or withdrawal of the invitation they never answered |
| `octoform members convert` | Confirmed conversion of one member to an outside collaborator |
| `octoform inspect apps` | Read-only. The GitHub Apps installed in the organization |
| `octoform ops workflow` | Confirmed `dispatch`, `enable` or `disable` of one workflow |
| `octoform ops run` | Confirmed `cancel` or `rerun` of one workflow run |
| `octoform ops runners` | `list` the self-hosted runners, or `remove` one after confirming |
| `octoform ops webhooks` | List the `deliveries` of one webhook, or `redeliver` one after confirming |
| `octoform ops interactions` | `show`, `limit` or `clear` the temporary limit on who can interact |
| `octoform ops members` | The `members` commands, and `withdraw` for a pending invitation |

All commands accept `--config <path>`, except `init`, which writes one. A run against several owners can be
narrowed with repeatable `--owner <login>`, and `--repo <name>` accepts a
qualified `owner/name` to resolve a name declared under more than one selected
owner. Planning and apply can also be narrowed with `--type <type>`, bounded
with `--concurrency <n>`, and told to stop at the first failing owner with
`--fail-fast` instead of continuing through the rest. The `members` commands
take the one person they are about as `--user <login>`, and `members invite`
takes the organization role to offer as `--role <role>`. An option that a
command does not use is a usage error.

The three `members` commands refuse two things whatever else is true: removing
or converting the only remaining owner, which would leave an organization
nobody can administer, and doing either to the account the run is
authenticated as, which could not put itself back. They act on one account, so
a configuration that declares several owners needs `--owner`. `members remove`
and `members convert` are destructive: they ask for the organization login to be
typed, and beside `--yes` they need `--allow-destructive`.

`octoform edit set <key> <value>` and `edit unset <key>` are the commands that
write the configuration. The key is one of the repository named by `--repo`, or
of the organization without it. The edited configuration is loaded and planned
first; the command shows the lines of the file and the changes they cause, asks,
writes the file and then applies those changes only. Nothing is written when
the configuration would be invalid, would not mean what was asked, or a change
would be blocked. [How it behaves](docs/decisions/0003-editing-the-configuration.md).

The `edit` commands of teams, roles, access, properties and rulesets do the
same without naming a key. This adds a person to a team, in
`organization.teams.platform.membership` and then on GitHub:

```sh
octoform edit team add --team platform --user octocat --role maintainer
```

`team remove` and `role revoke` need the list to be `authoritative`, so that
taking a name out of the file also takes the access away. There is no
`edit ruleset delete`: a ruleset left out of the configuration is not managed.

`octoform plan --out plan.json` saves the reviewed plan, and
`octoform apply --plan plan.json` performs exactly that plan or refuses,
naming which check failed. With `--format json`, every command
writes one versioned document to standard output, also when it fails. Exit status is a frozen set of classes: `0` success, `1` drift found
or a confirmation declined, `2` usage or configuration error, `3` authentication or
permission failure, `4` an operation was blocked, `5` an operation or the run
itself failed. Run without any arguments, `octoform` prints the help and exits `0`. The
[command reference](https://hector-ae21.github.io/octoform-docs/1.x/commands/)
documents every flag and output.

## Security and automation

Octoform reads credentials from a token passed by a programmatic caller, then
`GITHUB_TOKEN`, then `GH_TOKEN`. Nothing else is searched, and secrets are
never accepted as command-line flags. A configuration value shaped like an
issued GitHub token is rejected when the file loads, naming the YAML path
without echoing the value. Plans may still reveal private repository names and
settings, so their logs and artifacts require the same confidentiality as the
repositories they describe; a saved plan is written with owner-only
permissions where the platform supports them. An Actions variable is not a
secret: its value is printed in plans.

The value of an Actions secret is never in the configuration, in a plan or in the
output. The configuration names an environment variable that starts with
`OCTOFORM_SECRET_`, and no other variable can be named. The value is read when the
change is applied, and encrypted with the public key of the repository or
environment before it is sent. GitHub never returns it, so Octoform sets a missing
secret and leaves an existing one alone, unless `updated_since` asks for a newer
one.

Pull-request workflows should remain read-only. Place write credentials behind
a protected environment, explicit authorization, pinned dependencies, and a
concurrency boundary that prevents overlapping applies.

Governing the organization needs more than governing its repositories, and the
difference is worth stating before granting it. A base permission, an
organization ruleset and an organization role each reach every repository the
organization owns, including ones no configuration names, so each is reported
as `sensitive` in the plan. Deleting a team takes its child teams with it, and
taking somebody off a team takes them out of every repository that team
reached; both are reported as `destructive`. Nothing at this level is removed
because a file stopped mentioning it — a team, a property definition or a
member is removed only where the configuration says so, or through a command
that names the person and asks.

[`reference/permissions.json`](reference/permissions.json) states, per route and
per capability, which classic scope or fine-grained profile it needs. It is in
the repository and attached to each
[GitHub release](https://github.com/hector-ae21/octoform/releases), not in the
npm package. It is generated from the same
register the behavior is checked against, so it is what to read before deciding
what a token should be allowed to do.

There is no rollback command, and adding one would be a lie: GitHub does not
keep the previous value of most of these settings, so octoform could only
restore what it happened to read a moment earlier. The way back is the way
forward — correct the file and run again — which works because omission means
unmanaged and a plan is deterministic. What that does not recover is anything
GitHub destroyed rather than changed: a deleted team and its children, a
deleted custom property definition and every value repositories held for it, a
removed member's team memberships, a deleted label and its place on every issue
it marked. Each of those is reported as `destructive` in the plan, and none of
them happens because a line was left out of a file.

Four repository settings exist only in GitHub's GraphQL API and are read and
written there: `features.sponsorships`, `features.pull_requests`,
`repo.issue_creation` and `repo.pull_request_creation`. They are asked for only
when a policy manages one of them, they need a token GraphQL accepts, and a
change to one is blocked rather than attempted when the repository's node
identity could not be read. Everything else is REST, and a GraphQL failure
narrows to the same unreadable state a REST failure does, so the planner blocks
it for the same reason without knowing which transport observed it.

- [Security and trust](https://hector-ae21.github.io/octoform-docs/1.x/security/)
- [CI/CD automation](https://hector-ae21.github.io/octoform-docs/1.x/automation/)
- [Private vulnerability reporting](https://github.com/hector-ae21/octoform/security/advisories/new)

## Programmatic API

The package root exports the same configuration, observation, planning, apply,
classification, and reporting building blocks used by the CLI. Octoform is ESM
only and publishes TypeScript declarations.

See the
[programmatic API overview](https://hector-ae21.github.io/octoform-docs/1.x/reference/#programmatic-api)
for the supported export surface and stability boundary.

## Versions and support

Octoform uses complete Semantic Versioning numbers without prerelease or build
suffixes. A breaking change increments the major version, and
[what stays the same in `1.x`](docs/compatibility.md) lists the contracts that a
minor or patch version keeps. Version branches use `vMAJOR.x` and the highest
supported line is the default branch. `0.x` gets no more fixes.

The `1.0` documentation URL follows the newest published `1.0.x` package while
immutable patch URLs remain available. Review the
[version policy](https://hector-ae21.github.io/octoform-docs/1.x/releases/)
and [changelog](CHANGELOG.md) before updating.

## Contributing

Issues and pull requests are welcome. Start with
[CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow, testing
contract, and the rule that product-specific behavior belongs in configuration.

Thanks to all [contributors](https://github.com/hector-ae21/octoform/graphs/contributors).

## Support

If this project is useful to you, you can support its maintenance on [Ko-fi](https://ko-fi.com/hectorae21).

## License

[MIT](LICENSE)
