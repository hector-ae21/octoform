---
title: Govern GitHub organizations and repositories as declared state
description: Review and apply consistent GitHub governance, from one organization's member policies down to one repository's labels, from a single explicit policy.
nav: Home
hero:
  eyebrow: Declarative GitHub governance · Octoform 1.x
  title: Make GitHub policy visible
  highlight: before it becomes real
  lead: Octoform compares an explicit YAML policy with the current state of your GitHub organization and its repositories, builds a deterministic plan, and applies only the changes you approve.
actions:
  - label: Build your first plan
    page: getting-started/index
    primary: true
  - label: Explore the architecture
    page: architecture/index
    primary: false
facts:
  - value: MIT
    label: Open source license
  - value: Node.js 22+
    label: Required by the npm package
  - value: npm
    label: Published as @hector21/octoform
  - value: 1.x
    label: Documented line, with its stable contract
---

octoform plan

```text
3 change(s) across 1 repositories:

  (example-org: the organization itself)
    organization.members.base_permission: write -> read
    organization.teams.platform-on-call: (unset) -> platform-on-call (Platform on-call); closed; under platform

  example-service
    access.teams.platform: (unset) -> maintain
```

Octoform 1.x has a [stable contract](releases/compatibility.md) and is published on npm as [`@hector21/octoform`](https://www.npmjs.com/package/@hector21/octoform).

## Governance is a reviewable workflow

Every run separates what you intend, what
GitHub currently exposes, and what Octoform is actually allowed to change.

### Describe only what you manage

*01 · Declare*

Omitted settings remain untouched, and nothing is removed because a line was
left out. Defaults, repository types, and repository overrides resolve field by
field into one effective policy.

### See drift and blocked work

*02 · Review*

The plan identifies current and desired values, warnings, unsupported
capabilities, and operations the supplied token cannot prove safe.

### Confirm deliberate changes

*03 · Apply*

Octoform presents the planned operations before mutation and reports each
outcome without treating unreadable state as permission to overwrite it.

## Start with the smallest useful policy

```yaml title="octoform.yml"
owner: your-account

defaults:
  features:
    wiki: false
  security:
    vulnerability_alerts: true
```

The example manages two explicit settings and makes no claim about anything
else. Produce a read-only plan before considering an apply:

```console
octoform plan --config octoform.yml
```

[Follow the complete quick start →](getting-started/index.md)

## Safety is part of the model

### Omission means unmanaged

A short configuration cannot silently become an instruction to disable or
delete settings you never declared.

### Capability comes from evidence

Owner kind, repository visibility, token permissions, and GitHub responses
decide whether an operation is available—not a hard-coded commercial plan name.

### Uncertainty blocks mutation

If Octoform cannot read enough state to produce a trustworthy diff, the plan
surfaces the block instead of inventing a safe-looking answer.

## The account, not only its repositories

Octoform 1.x governs the organization above
the repositories: its profile, what members may do, its GitHub Actions settings, its
custom properties, the rulesets it aims at repositories it selects, its teams and its
roles. All of it appears in the same plan, and all of it is confirmed the same way.

<!-- cards -->

- **[Reach is stated, not discovered](configuration/organization.md)**

  <a id="reach-is-stated-not-discovered"></a>
  A base permission, an organization ruleset and an organization role each reach
  every repository the account owns — including ones no policy names. Each is
  reported as `sensitive` before it is applied.

  [Read the organization block](configuration/organization.md)

- **[Membership asks first](commands/members.md)**

  <a id="membership-asks-first"></a>
  Inviting, removing or converting one person is a command that names them, says
  what will happen, and waits. An invitation is addressed to a person, not
  reconciled by a schedule.

  [Read the members commands](commands/members.md)

- **[Nothing is removed by omission](guides/organization-governance.md)**

  <a id="nothing-is-removed-by-omission"></a>
  Every removable resource has a word that has to be written: `none` for a grant,
  `mode: absent` for a team, a label or a property definition. Deleting a line
  stops managing something; it never destroys it.

  [Follow the organization guide](guides/organization-governance.md)

<!-- /cards -->

> [!NOTE]
> **Current documentation:** this site covers every Octoform `1.x`. What arrived after `1.0.0` says since
> which version it works. See [what each version brings](releases/index.md#what-each-version-brings).

## Find your way

<!-- cards two -->

- **[Guides](guides/index.md)**

  <a id="guides"></a>
  Plan and apply, govern an organization and work across accounts.

  [Open the guides](guides/index.md)

- **[Reference](reference/index.md)**

  <a id="reference"></a>
  Commands, configuration keys, exit codes and the policy schema.

  [Open the reference](reference/index.md)

- **[Architecture](architecture/index.md)**

  <a id="architecture"></a>
  Requirements, structure, behavior, trust and delivery, with diagrams.

  [Open the architecture](architecture/index.md)

- **[Releases](releases/index.md)**

  <a id="releases"></a>
  What each version brings and what stays the same in 1.x.

  [Open the releases](releases/index.md)

<!-- /cards -->

## GitHub or GitLab?

Which one do you need? Octoform is for GitHub. The same approach for GitLab
is Kitsuform. They are two separate tools, and their policy files are not
interchangeable.

<!-- cards two -->

- **[GitHub](getting-started/index.md)**

  <a id="github"></a>
  Octoform, documented here.

  [Get started with Octoform](getting-started/index.md)

- **[GitLab](https://docs.harrechea.dev/kitsuform/)**

  <a id="gitlab"></a>
  Kitsuform has a site of its own.

  [Open the Kitsuform documentation](https://docs.harrechea.dev/kitsuform/)

<!-- /cards -->
