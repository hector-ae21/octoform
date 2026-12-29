---
title: Security settings
description: Configure repository security features while respecting GitHub capability evidence in Octoform 1.0.
---

Security features span several GitHub endpoints and availability tiers.
Octoform reads each requested setting before planning and blocks mutation when
GitHub does not expose trustworthy current state.

## `security`

**Shape:** optional toggle object inside any policy layer.

```yaml
defaults:
  security:
    vulnerability_alerts: true
    automated_security_fixes: true
    private_vulnerability_reporting: true
```

| Field | Apply operation |
| --- | --- |
| `vulnerability_alerts` | Enable or disable Dependabot alerts |
| `automated_security_fixes` | Enable or disable Dependabot security updates |
| `private_vulnerability_reporting` | Enable or disable private vulnerability reporting |
| `secret_scanning` | Repository update under `security_and_analysis` |
| `secret_scanning_push_protection` | Repository update under `security_and_analysis` |
| `code_scanning_default_setup` | Update CodeQL default setup |
| `immutable_releases` | Enable or disable immutable releases |

`0.7.0` added these, all under `security_and_analysis`:

| Field | What it turns on |
| --- | --- |
| `code_security` | GitHub Code Security |
| `advanced_security` | GitHub Advanced Security, for accounts that have it as one product |
| `secret_scanning_non_provider_patterns` | Secret scanning for patterns that belong to no provider, such as private keys |
| `secret_scanning_ai_detection` | Detection of generic secrets with AI |
| `secret_scanning_delegated_alert_dismissal` | Dismissing an alert needs approval |
| `secret_scanning_delegated_bypass` | Bypassing push protection needs approval |

GitHub can accept one of these changes and leave the setting as it was, when the plan of the
account does not include it. Octoform reads the answer and reports the change as blocked.

`code_security` and `advanced_security` cannot be declared together: an account has one or the
other. On a repository that is not public, turning either on can use paid licenses. The plan marks
it with the risk `cost`, and applying it needs the same authorization as a destructive change.

Each field is tri-state. A concrete boolean manages it; `null` cancels an
inherited value; omission contributes no policy at that layer.

`immutable_releases` stops a published release and its assets from being
changed after the fact. It is an ordinary managed setting, and turning it on is
the direction that is hard to reverse in practice: releases published while it
was on cannot be edited afterwards. When the account enforces immutable releases
across its repositories, a change to it is blocked with that reason.

To apply one set of settings to many repositories, an organization can also use
[security configurations](organization-security.md#security-configurations). A setting that an
enforced configuration holds cannot be changed in the repository.

The secrets that Dependabot uses, and the private repositories it may read, are in
[Dependabot access](dependabot.md).

## Capability evidence

Private repository access to secret scanning and CodeQL default setup depends
on GitHub availability and permissions. GitHub may omit unavailable fields
instead of returning `false`. Octoform treats omission as unreadable and
reports a blocked change.

The configuration never names a GitHub commercial plan. Owner kind,
repository visibility, token permissions, returned fields, and endpoint
responses provide the evidence used for each plan.

## Options of the CodeQL default setup

```yaml
defaults:
  security:
    code_scanning_default_setup: true
    code_scanning:
      languages: [javascript-typescript, actions]
      query_suite: extended
      threat_model: remote
      runner: { type: labeled, label: code-scanning }
```

> [!NOTE]
> **Available since 0.7.0**
>

| Field | Value | Meaning |
| --- | --- | --- |
| `languages` | `actions`, `c-cpp`, `csharp`, `go`, `java-kotlin`, `javascript-typescript`, `python`, `ruby`, `swift` | What is analyzed. The list is complete |
| `query_suite` | `default`, `extended` | How many queries run |
| `threat_model` | `remote`, `remote_and_local` | Whether local input, such as files and arguments, is untrusted too |
| `runner` | `type: standard`, or `type: labeled` with `label` | Where the analysis runs |

The options need the default setup to be on, declared or stored. GitHub applies the change in the
background, so a plan made right after can still show the old values. The languages appear when the
first analysis ends.

Analyzing less than before is `sensitive`: fewer languages, the `default` suite, or the `remote`
model.

## Who approves a bypass of push protection

```yaml
defaults:
  security:
    secret_scanning_delegated_bypass: true
    secret_scanning_bypass_reviewers:
      - { team: security }
      - { role: security_manager, mode: exempt }
```

> [!NOTE]
> **Available since 0.7.0**
>

Each entry names a team by its slug or an organization role by its name. `mode` is `always` when
left out, or `exempt`. Octoform sends the mode you write; the reference of GitHub's API does not explain
how the two differ.

The list is complete: a reviewer that is not listed is removed. A name that does not exist blocks
the change. A personal account has no teams or roles, so there the list is blocked.

## Dependabot runner

```yaml
defaults:
  security:
    dependabot_runner: { type: labeled, label: dependabot, group: builders }
```

> [!NOTE]
> **Available since 1.4.0**
>

| Field | Value | Meaning |
| --- | --- | --- |
| `type` | `standard`, `labeled` | Standard runners of GitHub, or runners with a label |
| `label` | Text | The label of the runners. Needed by `labeled` |
| `group` | Text | Their runner group. Only with `labeled`. Left out, there is no group |

The block is replaced as a whole between layers. GitHub takes labeled runners only on private and
internal repositories with GitHub Actions enabled. Elsewhere the change is blocked, with
`unsupported.visibility` on a public repository and `unsupported.value` while Actions is disabled.

## AI scans

```yaml
defaults:
  security:
    ai_scan:
      pull_requests: true
      repository: true
      scheduled: true
```

> [!NOTE]
> **Available since 1.4.0**
>

| Field | What it turns on |
| --- | --- |
| `pull_requests` | The AI scan of pull requests |
| `repository` | The AI scan of the whole repository |
| `scheduled` | A weekly AI scan of the default branch. Needs `repository` |

Each field is managed on its own, and only what differs is sent.

- Turning on the scheduled scan carries the warning `ai-scan.credits`: each scan uses AI credits.
- `scheduled: true` with `repository: false` is refused when the configuration loads. With
  `repository` left out and off on GitHub, the change is blocked before anything is applied.
- Where GitHub answers 403 or 404, a scan declared `true` is blocked with `unsupported.plan`, and
  one declared `false` is accepted as it is. A token without the permission gets the same answer.
- When the organization does not allow a change, it fails with GitHub's message.

An organization sets what its repositories can use in
[organization security](organization-security.md#ai-scans).

## CodeQL setup boundary

CodeQL default setup is incompatible with a repository-managed advanced setup
workflow. Enabling default setup can disable the advanced configuration. Leave
`code_scanning_default_setup` unmanaged for repositories that own a
`codeql.yml` workflow unless the migration is deliberate and separately
reviewed.

Since `0.5.0` the plan says so itself. Octoform reads the repository's workflow
files, and a policy that would enable default setup where a workflow uploads
code-scanning results carries a warning:

```text
    security.code_scanning_default_setup: false -> true  [warning: .github/workflows/codeql.yml upload code scanning results, and GitHub refuses those uploads while the default setup is configured]
```

It is a warning rather than a block because the migration is a legitimate thing
to want. What made it worth reporting is that GitHub refuses the combination
without either side reporting a failure: the uploads simply stop arriving.

Workflow files that could not be read produce their own warning, saying so,
rather than an assurance that there was nothing to disable.

## Plan and apply behavior

- Readable drift becomes an executable change.
- Unavailable or unreadable state becomes a blocked change with its reason.
- Turning a setting off is `sensitive`, and turning it on is `normal`.
- Repository-update security fields can be grouped with feature, merge, and
  repository settings.
- Dedicated security endpoints are attempted independently, so one failure
  does not suppress unrelated endpoint groups.

## Recovery

Declare and apply the previous boolean value. If a GitHub plan or permission
change makes the current state unreadable, Octoform cannot safely perform the
reversal; restore access or change the setting directly in GitHub, then run a
new plan. Removing the field only stops future management.

See [Security and trust](../security/index.md) for credential selection, token
lifecycle, output exposure, and incident response.
