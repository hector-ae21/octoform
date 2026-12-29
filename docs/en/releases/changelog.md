---
title: Changelog of 1.x
description: What changed in each version of Octoform 1.x, and from which version a page applies.
---

Each entry names the exact version that introduced a change. For a short view, see
[what each version brings](index.md#what-each-version-brings).

[Changes of `0.x`](changelog-0.x.md) are on a page of their own.

<a id="161-2026-12-29"></a>
## 1.6.1 — 2026-12-29

**Applies from:** `1.6.1`  
**Compatibility:** configurations, commands and output from `1.6` need no change.

### Changed

- The documentation moved to <https://docs.harrechea.dev/octoform/>, in English and Spanish. The links of the package
  point there.

The [1.6.1 application Release][release-161] contains the package evidence and
machine-readable references.

[release-161]: https://github.com/hector-ae21/octoform/releases/tag/v1.6.1

<a id="160-2026-12-29"></a>
## 1.6.0 — 2026-12-29

**Applies from:** `1.6.0`  
**Compatibility:** configurations and output from `1.5` need no change. Running without arguments now exits `0` instead
of `2`.

### Changed

- Without arguments, `octoform` [prints its help](../commands/execution-contract.md#exit-codes) and exits with status
  `0`. It exited `2` before, so a script that relied on that failure must check its arguments itself.

The [1.6.0 application Release][release-160] contains the package evidence and
machine-readable references.

[release-160]: https://github.com/hector-ae21/octoform/releases/tag/v1.6.0

<a id="152-2026-12-29"></a>
## 1.5.2 — 2026-12-29

**Applies from:** `1.5.2`  
**Compatibility:** configurations and output from `1.5` need no change. `config migrate --write` now refuses where it
cannot check the files with `git`.

### Fixed

- [`config migrate --write`](../commands/config.md#config-migrate) overwrote the files without checking them when
  `git` could not be run, as in the container image, or failed. It now refuses, writes nothing and exits with status
  `2`. A file that `git` says is outside a working tree is written as before.

The [1.5.2 application Release][release-152] contains the package evidence and
machine-readable references.

[release-152]: https://github.com/hector-ae21/octoform/releases/tag/v1.5.2

<a id="151-2026-12-29"></a>
## 1.5.1 — 2026-12-29

**Applies from:** `1.5.1`  
**Compatibility:** configurations, commands and output from `1.5` need no change.

<a id="fixed_1"></a>
### Fixed

- The Linux [executables](../getting-started/installation.md#linux-executables) of `1.5.0` needed `libatomic`, which
  many systems do not have, and did not start there. Every executable is now built with Node.js 24.24.0.

The [1.5.1 application Release][release-151] contains the package evidence and
machine-readable references.

[release-151]: https://github.com/hector-ae21/octoform/releases/tag/v1.5.1

<a id="150-2026-12-29"></a>
## 1.5.0 — 2026-12-29

**Applies from:** `1.5.0`  
**Compatibility:** configurations, commands and output from `1.4` need no change.

### Added

- Single [executables](../getting-started/installation.md) for Linux, macOS and Windows, on x64 and arm64, attached to
  each GitHub release and listed in its `SHA256SUMS`. They run without Node.js. They ignore `NODE_OPTIONS`, and the
  Windows and macOS ones are not signed with a paid certificate.
- A container image for `linux/amd64` and `linux/arm64`, published as `ghcr.io/hector-ae21/octoform` and
  `hectorarrechea/octoform` on Docker Hub. It runs as a user that is not root.

The [1.5.0 application Release][release-150] contains the package evidence and
machine-readable references.

[release-150]: https://github.com/hector-ae21/octoform/releases/tag/v1.5.0

<a id="140-2026-12-29"></a>
## 1.4.0 — 2026-12-29

**Applies from:** `1.4.0`  
**Compatibility:** configurations, commands and output from `1.3` need no change.

<a id="added_1"></a>
### Added

- [`security.dependabot_runner`](../configuration/security-settings.md#dependabot-runner) sets where Dependabot runs
  on a repository: standard runners, or runners with a label and an optional group.
- [`security.ai_scan`](../configuration/security-settings.md#ai-scans) turns the AI scans of pull requests, of the
  repository and on a schedule on and off. The scheduled one carries the warning `ai-scan.credits`.
- [`organization.security.ai_scan`](../configuration/organization-security.md#ai-scans) sets the first two for a whole
  organization, applied before its repositories.
- [`init`](../commands/init.md) writes the labeled Dependabot runner and the AI scans that are on.

The [1.4.0 application Release][release-140] contains the package evidence and
machine-readable references.

[release-140]: https://github.com/hector-ae21/octoform/releases/tag/v1.4.0

<a id="132-2026-12-28"></a>
## 1.3.2 — 2026-12-28

**Applies from:** `1.3.2`  
**Compatibility:** configurations, commands and output from `1.3` need no change.

<a id="fixed_2"></a>
### Fixed

- `plan`, `apply`, `savePlan` and `applySavedPlan` refuse a `concurrency` that is not a positive integer with a
  `ConfigError`, before anything is asked of GitHub. `NaN` used to examine nothing and report no changes.
  `Infinity` and fractions are refused too, as `--concurrency` already did.
- The library exports [`StoppedError` and `RateLimitError`](../reference/api.md#errors), which it could already
  throw, so that a program can tell them apart.
- The notes on exit codes, in the help and the reference, speak of the `1.x` line instead of `v0`.

The [1.3.2 application Release][release-132] contains the package evidence and
machine-readable references.

[release-132]: https://github.com/hector-ae21/octoform/releases/tag/v1.3.2

<a id="131-2026-12-28"></a>
## 1.3.1 — 2026-12-28

**Applies from:** `1.3.1`  
**Compatibility:** commands and output from `1.3` keep working, and so does a configuration, unless it holds a
name or a path that is refused now.

### Security

- A name that is `.` or `..`, such as that of a label or an environment, is refused before anything is sent. It
  used to resolve inside the path of the request, so that the request acted on another resource. The change that
  holds it fails, or its read is reported as failed, saying which part of the route it is.
- A configuration is [refused when it loads](../configuration/index.md#names-and-paths), naming the key, if it
  holds `.` or `..` as the name of something a request names by its address. The same applies to a `files[].path`
  or a `file_exists` with a `.` or `..` segment.

The [1.3.1 application Release][release-131] contains the package evidence and
machine-readable references.

[release-131]: https://github.com/hector-ae21/octoform/releases/tag/v1.3.1

<a id="130-2026-12-25"></a>
## 1.3.0 — 2026-12-25

**Applies from:** `1.3.0`  
**Compatibility:** configurations, commands and output from `1.2` keep working.

<a id="added_2"></a>
### Added

- The library exports [`savePlan` and `applySavedPlan`](../reference/index.md#what-changed-in-130), which save a
  plan and apply it after somebody approved it.
- The [Octoform Action](../automation/octoform-action.md) shows the plan of a policy in the pull request that changes it.
  It has a repository and versions of its own.

The [1.3.0 application Release][release-130] contains the package evidence and
machine-readable references.

[release-130]: https://github.com/hector-ae21/octoform/releases/tag/v1.3.0

<a id="120-2026-12-25"></a>
## 1.2.0 — 2026-12-25

**Applies from:** `1.2.0`  
**Compatibility:** configurations, commands and output from `1.1` keep working.

<a id="added_3"></a>
### Added

- [`actions_policies`](../configuration/actions-policies.md), for repositories and organizations: which events and
  which people may run a workflow, and whether it needs a lockfile.

The [1.2.0 application Release][release-120] contains the package evidence and
machine-readable references.

[release-120]: https://github.com/hector-ae21/octoform/releases/tag/v1.2.0

<a id="110-2026-12-25"></a>
## 1.1.0 — 2026-12-25

**Applies from:** `1.1.0`  
**Compatibility:** configurations, commands and output from `1.0` keep working.

<a id="added_4"></a>
### Added

- [`octoform init`](../commands/init.md) writes a configuration that declares what an account already has. The
  plan of that file is empty.
- [`inspect config --repo`](../commands/inspect.md#where-each-value-comes-from) shows the policy of a repository,
  and the layer and file that decided each value.
- The library exports `initConfig`.

The [1.1.0 application Release][release-110] contains the package evidence and
machine-readable references.

[release-110]: https://github.com/hector-ae21/octoform/releases/tag/v1.1.0

<a id="101-2026-12-25"></a>
## 1.0.1 — 2026-12-25

**Applies from:** `1.0.1`  
**Compatibility:** configurations, commands and output from `1.0.0` keep working. Some configurations
that GitHub would have refused, or changed, are now reported before anything is sent.

`1.0.1` corrects cases where a plan said something that GitHub would not do, and adds nothing new.

### Before upgrading

- **Look for empty fields inside lists,** such as `required_approvals:` or `bypass:` in a ruleset. They
  now mean "not managed". Until you update, they can
  [lower or remove a protection](../configuration/document-composition.md#empty-is-not-null).

<a id="changed_1"></a>
### Changed

- `0.x` gets [no more fixes](compatibility.md#older-versions).

<a id="fixed_3"></a>
### Fixed

Plans that could weaken something:

- An [empty field in an entry of a list](../configuration/document-composition.md#empty-is-not-null) is no
  longer read as zero, as an empty list or as "remove".
- A [ruleset inherited from the organization](../configuration/branches-and-rulesets.md#comparison-boundary)
  is no longer taken for one of the repository that has the same name.
- The switch to `selected` repositories, for Actions and runner groups, waits for its list. If the list is
  blocked, so is the switch.

Plans that came back on every run:

- [Milestones](../configuration/collections.md#colors-and-dates) keep the day you declare.
- Topics with capitals, and full ref names in rulesets, match what GitHub stores.
- [Teams](../configuration/teams.md#the-slug-is-the-key) whose name leads to another slug, and a change of
  the type of a custom property, are blocked with the reason.
- `prevent_self_review` without reviewers is not planned again. GitHub does not store it.
- An [invitation that expired](../configuration/access.md#pending-invitations-are-read) is replaced by a new one.

Commands:

- `edit` [keeps the comments](../commands/edit.md) of the entries that do not change, says when a change
  removes some, and no longer reports as done a removal that changed nothing.
- `inspect members` and `inspect capabilities` fail when something could not be read.
- `config migrate` keeps comments and line endings, and never leaves half of the files written.
- `properties sync` and `classify` leave alone what the configuration excludes, and archived repositories.
- Options accept `--option=value`.

The [1.0.1 application Release][release-101] contains the package evidence and
[SHA-256 manifest][checksums-101].

<a id="100-2026-12-25"></a>
## 1.0.0 — 2026-12-25

**Applies from:** `1.0.0`  
**Compatibility:** configurations, commands and output from `0.9` keep working. Sixteen exports of the
library are gone.

From this version, [what works keeps working](compatibility.md) in every `1.x`.

<a id="before-upgrading_1"></a>
### Before upgrading

- **If you use the library,** check that you do not import a removed function. The
  [update guide](updating.md#updating-to-100) says what to use instead.

<a id="added_5"></a>
### Added

- [What stays the same in `1.x`](compatibility.md), and how long older versions are supported.
- `cli.json`, attached to each release, lists the values an option accepts and its default.

<a id="changed_2"></a>
### Changed

- `0.x` gets [no more fixes](compatibility.md#older-versions).

<a id="fixed_4"></a>
### Fixed

- **A token that stops working during a run stops the run.** Nothing more is sent, and the report says what
  was not attempted. See [how to continue](../security/incidents-and-recovery.md#a-token-that-stops-working-during-a-run).
- `edit` refuses a read-only configuration file on Linux and macOS too. It used to replace it.
- `inspect capabilities` fails when the token is refused or the request limit is spent while it reads. It
  used to report what it could not read as unknown, and end with `0`.

### Removed

- The library exports that were deprecated in `0.6.0`.

The [1.0.0 application Release][release-100] contains the package evidence and
[SHA-256 manifest][checksums-100].

[release-101]: https://github.com/hector-ae21/octoform/releases/tag/v1.0.1
[checksums-101]: https://github.com/hector-ae21/octoform/releases/download/v1.0.1/SHA256SUMS
[release-100]: https://github.com/hector-ae21/octoform/releases/tag/v1.0.0
[checksums-100]: https://github.com/hector-ae21/octoform/releases/download/v1.0.0/SHA256SUMS
