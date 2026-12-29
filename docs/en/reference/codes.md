---
title: Codes
description: Every stable code that Octoform puts on errors, warnings, findings and blocked changes, with its meaning.
---

The [JSON output](../commands/execution-contract.md#json-output) carries a code beside each
message. The message can change in any release. A code is never reused with another
meaning, so it is what a script should test.

> [!NOTE]
> **Available since 0.6.0**
>

## Errors, warnings and findings

These are in `error.code`, `warnings[].code` and the `code` of an audit finding.

### Usage

| Code | Meaning |
| --- | --- |
| `usage.unknown-command` | The command or subcommand does not exist, or an argument is left over. |
| `usage.unknown-option` | The option does not exist. |
| `usage.unused-option` | The command does not use the option, alone or beside the others. |
| `usage.invalid-value` | The value given to an option is not accepted. |
| `usage.missing-value` | An option, or the value an option needs, is missing. |

### Configuration

| Code | Meaning |
| --- | --- |
| `config.not-found` | A configuration file could not be read from disk. |
| `config.invalid` | The configuration could not be understood. |
| `config.unknown-key` | The configuration has a key that is not declared. |
| `config.not-applicable` | A declaration or a command does not apply to the owner. |
| `config.legacy-owner` | The configuration uses the single "owner" form. |
| `config.yaml-warning` | The YAML parser warns about a configuration file, which was still read. Since `0.8.1`. |
| `config.unknown-selection` | A selector names something the run does not have. |
| `config.not-editable` | The key cannot be edited by a command and has to be edited by hand. Since `0.9.0`. |
| `config.edit-ineffective` | The edit would not mean what it says once the configuration files are merged. Since `0.9.0`. |
| `config.changed` | A configuration file changed while the command ran. Since `0.9.0`. |
| `config.not-written` | The configuration file could not be written. Since `0.9.0`. |
| `config.not-synchronized` | GitHub was changed, or would be, without writing the configuration. Since `0.9.0`. |

### Credentials

| Code | Meaning |
| --- | --- |
| `auth.missing` | No token was found. |
| `auth.rejected` | GitHub refused the token. |
| `auth.scope` | The token lacks a required scope. |
| `auth.no-user` | No user is behind the token. |

### GitHub

| Code | Meaning |
| --- | --- |
| `github.error` | A request to GitHub failed, or did not answer what was needed. |
| `github.rate-limit` | A GitHub rate limit was reached or is close. |
| `github.unavailable` | GitHub answered with a server error. |
| `github.not-found` | What was asked for does not exist on GitHub, or the token cannot see it. |

### Saved plan

| Code | Meaning |
| --- | --- |
| `plan.unsupported-schema-version` | The saved plan has a schema version that is not supported. |
| `plan.octoform-version-mismatch` | The saved plan was made by another Octoform version. |
| `plan.expired` | The saved plan has expired. |
| `plan.actor-mismatch` | The saved plan was made by another account. |
| `plan.owner-identity-mismatch` | An owner is not the account the saved plan was made against. |
| `plan.config-digest-mismatch` | The resolved configuration changed since the plan was saved. |
| `plan.source-digest-mismatch` | A configuration file changed since the plan was saved. |
| `plan.unreadable` | The plan file could not be read, or is not a saved plan. |
| `plan.stale` | GitHub no longer matches what the saved plan recorded. |
| `plan.incomplete` | The saved plan leaves out what could not be read. |
| `plan.not-saved` | No plan file was written. |
| `plan.unwritable` | The path given cannot take a saved plan, which goes to a regular file. |

### Run

| Code | Meaning |
| --- | --- |
| `run.not-attempted` | The owner was not run. |
| `run.declined` | The question was declined, or got no answer. |
| `run.needs-permission` | Destructive changes were not authorized by their flag. |
| `run.refused` | The command refused to do what was asked, to protect the account. |
| `run.blocked` | A change the command needs cannot be made, or waits for one that is pending. Since `0.9.0`. |
| `run.state-conflict` | What GitHub holds does not allow the operation as it stands. Since `0.8.0`. |
| `run.unexpected` | Something failed that Octoform did not expect. |
| `run.unsupported-node` | This Node.js is older than Octoform requires. |
| `run.stale-build` | The build is older than the source it was built from. |
| `run.repository-excluded` | The repository asked for is excluded by the configuration. |
| `run.repository-archived` | The repository asked for is archived. |
| `run.organization-left-out` | A narrowed run leaves organization changes out. |
| `run.no-property-values` | No repository holds a value of the property that stores types. |

### Audit findings

| Code | Meaning |
| --- | --- |
| `audit.no-type` | A repository has no type recorded. |
| `audit.no-description` | A repository has no description. |
| `audit.no-topics` | A repository has no topics. |
| `audit.too-many-topics` | A repository has more topics than the limit. |

## Blocked changes

A blocked change has `blocked`, the reason in words, and `blockedCode`. A change that
`apply` did not attempt has the code too.

| Code | Meaning |
| --- | --- |
| `read.forbidden` | GitHub refused to let the token read what the change needs. |
| `read.not-found` | GitHub answered that what had to be read does not exist, or is not visible. |
| `read.rate-limited` | A GitHub rate limit stopped the read the change needs. |
| `read.failed` | The read failed: GitHub answered with an error or could not be reached. Since `1.3.1`, also a request that was [not sent](../configuration/index.md#names-and-paths). |
| `read.incomplete` | GitHub answered without something the change needs, and reported no error. |
| `unsupported.owner-kind` | A personal account does not have what the change needs. |
| `unsupported.plan` | The plan of the account does not offer it on this repository. |
| `unsupported.visibility` | GitHub does not offer it at the visibility of the repository. |
| `unsupported.setting` | Octoform does not know the setting. |
| `unsupported.value` | The value is beyond what GitHub accepts here. |
| `unsupported.enforced` | An organization or enterprise fixes it, so it cannot be changed here. |
| `declaration.missing` | The configuration has to declare something else alongside it. |
| `declaration.invalid` | What the configuration declares contradicts itself or cannot be kept. |
| `guard.lockout` | It could take access away from the account the run is authenticated as. |
| `guard.actor-unknown` | The account the run is authenticated as is unknown. |
| `reference.not-found` | A declared name matches nothing that exists or can be seen. |
| `dependency.blocked` | It waits for a change that is blocked. |
| `dependency.failed` | A change it depends on was not applied. |
| `secret.unavailable` | The environment variable that holds the value is not set or is empty. Since `0.7.0`. |
| `conflict.current-name` | The current name is not one the configuration renames from. |
| `conflict.state` | What GitHub holds makes the change impossible as it stands. |

When something could not be read, the reason ends with what GitHub answered. Often a
permission is missing; [credentials and permissions](../security/credentials-and-permissions.md)
lists what each part of a policy takes.

## Warnings on a change

A change with a warning can be applied, and has a consequence to know first. It has
`warning` and `warningCode`.

| Code | Meaning |
| --- | --- |
| `read.forbidden` | GitHub refused to let the token check what the change affects. |
| `read.not-found` | What had to be checked does not exist, or is not visible. |
| `read.rate-limited` | A GitHub rate limit stopped the check of what the change affects. |
| `read.failed` | The check of what the change affects failed. |
| `read.incomplete` | What the change affects could not be fully checked. |
| `pull-request-cap.disabled` | The pull request cap is off, so the number limits nothing yet. Since `0.8.0`. |
| `copilot.runner-replaced` | The write replaces an inherited runner, or drops its labels or group. Since `0.8.0`. |
| `removal.contents` | Something else is deleted or detached along with it. |
| `rename.configuration` | The configuration names the old name and has to be edited. |
| `rename.preserved` | The rename keeps what the old name is attached to. |
| `workflow.affected` | Workflows of the repository stop working as they did. |
| `change.irreversible` | Changing the configuration back does not undo it. |
| `deploy-key.writes` | A deploy key that can write has the access of an admin member. Since `0.7.0`. |
| `deploy-key.replaced` | A deploy key is removed and added again to change it. Since `0.7.0`. |
| `pages.may-be-public` | A site of a repository that is not public may be public. Since `0.7.0`. |
| `pages.no-certificate` | HTTPS cannot be enforced until the domain has a certificate. Since `0.7.0`. |
| `security-configuration.moves` | Attaching takes repositories from another configuration. Since `0.7.0`. |
| `ai-scan.credits` | The scheduled AI scan uses AI credits each time it runs. Since `1.4.0`. |
| `webhook.plain-http` | A webhook delivers without encryption. Since `0.7.0`. |
| `webhook.unverified-tls` | A webhook delivers without verifying the certificate of the receiver. Since `0.7.0`. |
