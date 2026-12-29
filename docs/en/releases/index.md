---
title: Releases
description: What each Octoform version brings and which versions are supported.
nav: Release overview
---

This documentation covers every Octoform `1.x`. A setting or a command that arrived after `1.0.0` says so with
**Available since**, followed by the version. What has no such notice works in all of `1.x`.

## What each version brings

| Version | In one sentence | What is new |
| --- | --- | --- |
| [`1.6.1`](changelog.md#161-2026-12-29) | Documentation moved | The documentation is at <https://docs.harrechea.dev/octoform/>, in English and Spanish |
| [`1.6.0`](changelog.md#160-2026-12-29) | Help by default | Without arguments, `octoform` [prints its help](../commands/execution-contract.md#exit-codes) and exits `0` |
| [`1.5.2`](changelog.md#152-2026-12-29) | Safer migration | Fix. [`config migrate --write`](../commands/config.md#config-migrate) writes nothing when it cannot check the files with `git` |
| [`1.5.1`](changelog.md#151-2026-12-29) | Linux executables | Fix. Those of `1.5.0` needed `libatomic`, which many systems do not have, and [did not start there](../getting-started/installation.md#linux-executables) |
| [`1.5.0`](changelog.md#150-2026-12-29) | Without Node.js | [Executables and a container image](../getting-started/installation.md). The Linux executables needed `libatomic` |
| [`1.4.0`](changelog.md#140-2026-12-29) | AI scans and Dependabot runners | [AI scans](../configuration/security-settings.md#ai-scans) of repositories and organizations, and the [Dependabot runner](../configuration/security-settings.md#dependabot-runner) |
| [`1.3.2`](changelog.md#132-2026-12-28) | Safer library calls | Fix. The library refuses a [`concurrency`](../reference/index.md#what-changed-in-132) that is not a positive integer, and exports `StoppedError` and `RateLimitError` |
| [`1.3.1`](changelog.md#131-2026-12-28) | Safer requests | Security fix. A request that would reach [another address](../configuration/index.md#names-and-paths) is refused |
| [`1.3.0`](changelog.md#130-2026-12-25) | Automate | The [Octoform Action](../automation/octoform-action.md), and [saved plans](../reference/index.md#what-changed-in-130) from the library |
| [`1.2.0`](changelog.md#120-2026-12-25) | Who may run workflows | [Actions policies](../configuration/actions-policies.md) for repositories and organizations |
| [`1.1.0`](changelog.md#110-2026-12-25) | Start and understand | [`init`](../commands/init.md) writes a configuration from an account. [`inspect config --repo`](../commands/inspect.md#where-each-value-comes-from) says where each value comes from |
| [`1.0.1`](changelog.md#101-2026-12-25) | Correct plans | Fixes only. Update to it from `1.0.0` |
| [`1.0.0`](changelog.md#100-2026-12-25) | A stable contract | [What works keeps working](compatibility.md) in every `1.x` |
| [`0.x`](changelog-0.x.md) | How Octoform was built | [No longer supported](compatibility.md#older-versions) |

Run `octoform --version` to see which one you have.

## Find what you need

<!-- cards -->

- **[Match a version](versioning.md)**

  <a id="match-a-version"></a>
  See how the documentation follows the versions of Octoform and where it is
  published.

  [Read versioning and URLs](versioning.md)

- **[Know what will not change](compatibility.md)**

  <a id="know-what-will-not-change"></a>
  See which parts of Octoform keep working in every `1.x`, and how long older
  versions are supported.

  [Read the compatibility promise](compatibility.md)

- **[Review patch changes](changelog.md)**

  <a id="review-patch-changes"></a>
  Identify the exact patch that introduced a fix, compatibility boundary, or
  documentation clarification.

  [Read the changelog](changelog.md)

- **[Update safely](updating.md)**

  <a id="update-safely"></a>
  Review the changelog, validate configuration,
  produce a narrow plan, and retain a recovery path.

  [Follow the update procedure](updating.md)

- **[Verify publication](publication.md)**

  <a id="verify-publication"></a>
  See where the documentation lives, how it is checked and where it is
  published.

  [Read about the publication](publication.md)

<!-- /cards -->

## Documentation of older versions

The documentation of earlier versions is no longer published. This is what each one brought:

| Version | Last patch | Brought | Node.js |
| --- | --- | --- | --- |
| `1.0` | `1.0.0` | The first stable version. This documentation replaces it | 22 or newer |
| `0.9` | `0.9.1` | Commands that edit the configuration | 22 or newer |
| `0.8` | `0.8.1` | Operations, Codespaces and Copilot | 22 or newer |
| `0.7` | `0.7.0` | Secrets, security settings, webhooks and Pages | 22 or newer |
| `0.6` | `0.6.0` | GitHub Actions and environments | 22 or newer |
| `0.5` | `0.5.2` | Organizations, teams and roles | 20 or newer |
| `0.4` | `0.4.1` | Several accounts in one configuration | 20 or newer |
| `0.3` | `0.3.2` | Repositories of one account | 20 or newer |

## Release records

- [Application changelog](https://github.com/hector-ae21/octoform/blob/v1.x/CHANGELOG.md)
  records Octoform behavior changes and upgrade notes.
- [npm package versions](https://www.npmjs.com/package/@hector21/octoform?activeTab=versions)
  identify immutable published application artifacts.
- The [1.6.1 SHA-256 manifest][checksums] verifies the generated references
  attached to the latest application Release.

[checksums]: https://github.com/hector-ae21/octoform/releases/download/v1.6.1/SHA256SUMS
