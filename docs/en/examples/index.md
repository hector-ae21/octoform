---
title: Validated examples
description: Choose and download a complete Octoform 1.x configuration for a focused governance workflow.
nav: Example catalog
---

Every root configuration in this catalog is loaded with Octoform in every pull
request. Owners and
repositories are intentionally fictitious.

> [!TIP]
> **Start with a plan**
>
> Replace the placeholder owner, provide an appropriately scoped token, and
> run `octoform plan` before considering `apply`.

<!-- cards -->

- **[Organization](organization.md)**

  <a id="organization"></a>
  Govern the account itself — profile, member policies, custom properties and
  organization rulesets — in the same reviewed plan as its repositories.

  [Open the organization policy](organization.md)

- **[Teams and access](teams-and-access.md)**

  <a id="teams-and-access"></a>
  Declare teams and their nesting, who is on each one, who holds an organization
  role, and what each of them may reach.

  [Open the teams and access policy](teams-and-access.md)

- **[Multi-owner](multi-owner.md)**

  <a id="multi-owner"></a>
  Govern an organization and a personal account from one document, with the
  shared policy written once.

  [Open the multi-owner policy](multi-owner.md)

- **[Reviewed plan](reviewed-plan.md)**

  <a id="reviewed-plan"></a>
  Separate approving a change from carrying it out, using a saved plan that
  refuses to drift between the two.

  [Open the reviewed-plan policy](reviewed-plan.md)

- **[Minimal policy](minimal.md)**

  <a id="minimal-policy"></a>
  Manage one merge setting across every selected repository. This is the
  smallest configuration that produces a mutable plan.

  [Open the minimal policy](minimal.md)

- **[Audit only](audit-only.md)**

  <a id="audit-only"></a>
  Report missing public metadata without declaring desired repository settings
  or making mutation possible.

  [Open the audit-only policy](audit-only.md)

- **[Personal account](personal-account.md)**

  <a id="personal-account"></a>
  Classify repositories from local evidence and use repository rulesets without
  depending on organization custom properties.

  [Open the personal-account policy](personal-account.md)

- **[Branch patterns](branch-patterns.md)**

  <a id="branch-patterns"></a>
  Compare the default-branch token, exact branches, glob patterns, and a fixed
  set of maintained branches.

  [Open the branch-pattern examples](branch-patterns.md)

- **[Scheduled audit](scheduled-audit.md)**

  <a id="scheduled-audit"></a>
  Use a policy that stays observational even if someone invokes `apply` against
  the same file.

  [Open the scheduled-audit policy](scheduled-audit.md)

- **[Shared presets](shared-presets.md)**

  <a id="shared-presets"></a>
  Compose owner-neutral project and security policies from organization or
  personal-account root configurations.

  [Open the shared-presets example](shared-presets.md)

<!-- /cards -->

## What validation proves

`npm run examples:check` loads every root file, resolves its imports, and
rejects invalid configuration. Validation proves compatibility with the
Octoform of the same repository; it does not prove that the placeholder policy is
appropriate for a particular repository, token, or GitHub plan.

It proves less than usual for the two organization examples, and the difference
is worth knowing. Loading a file establishes that every key is spelled the way
the release accepts. It cannot establish what a `base_permission` or a `~ALL`
condition would reach in *your* organization — only a plan against that
organization can, which is why both examples say to run one first.
