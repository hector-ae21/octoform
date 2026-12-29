---
title: What stays the same in 1.x
description: The contracts that every Octoform 1.x version keeps, what can be added, what is not covered, and how long older versions are supported.
---

From `1.0.0`, a new minor or patch version does not break what is listed here. A change that would
break it waits for `2.0`.

| Contract | What you can rely on |
| --- | --- |
| [Configuration](../configuration/index.md), `version: 1` | A file that loads keeps loading, and means the same. New keys are optional |
| [Commands and options](../commands/index.md) | They keep their names, their values and their defaults |
| [Exit statuses](../commands/execution-contract.md#exit-codes) | `0` to `5` keep their meaning |
| [JSON output](../commands/execution-contract.md#json-output), `schemaVersion: 2` | A field keeps its name, its type and its meaning |
| [Codes](../reference/codes.md), such as `config.invalid` | A code is never used for something else |
| [Library](../reference/index.md#programmatic-api) | What the package root exports keeps its name and accepts the same arguments |

The [`reference/`](https://github.com/hector-ae21/octoform/tree/HEAD/reference) folder of the repository holds
these contracts as files. A test compares every change with the ones recorded for `1.0.0`.
[ADR-015](../architecture/decisions/adr-015-compare-the-contract.md) explains how.

Since `1.6.0`, running with no arguments shows the help with exit status `0`; before,
it was a usage error with exit status `2`.

## What can be added

A minor version can add keys, commands, options, output fields, codes, exports and members of a type
that Octoform returns.

In a program that reads the output:

- ignore a field you do not know;
- treat a code you do not know by the exit status.

## What is not covered

- **Text written for people**: messages, reports, prompts and their layout. Use `--format json` and the
  codes in a script.
- **A saved plan in another version.** The version that saved a plan is the one that applies it.
- **Which requests are sent to GitHub**, how many, and in what order.
- **Files inside the package** that the package root does not export.
- **What GitHub decides.** When GitHub removes or changes a setting, Octoform follows in a minor version,
  and the changelog says so.

Three more changes can arrive without a major version:

- **A security fix** can refuse something that was accepted, when accepting it is the problem.
- **A bug fix** can change a result that contradicted this documentation.
- **A Node.js version** can stop being supported in a minor version, once Node.js has ended its support.

## How something is retired

1. A minor version announces it in the [changelog](changelog.md) and, where it can, warns when it is used.
   It keeps working.
2. The next major version can remove it. The changelog says what to use instead.

## Where `1.0` runs

| Part | Supported |
| --- | --- |
| Node.js | For the npm package, 22 or newer. Versions 22, 24 and 26 are tested |
| [Executables](../getting-started/installation.md) | Since `1.5.0`, without Node.js: Linux, macOS and Windows on x64 and arm64. The Linux ones need [glibc 2.28 or newer and `libstdc++`](../getting-started/installation.md#linux-executables) |
| [Container image](../getting-started/installation.md) | Since `1.5.0`, `linux/amd64` and `linux/arm64` |
| GitHub | `github.com`, with REST API version `2026-03-10` |
| Accounts | Organizations and personal accounts. Some settings exist only in organizations, and each page says so |

## Older versions

The newest `1.x` gets features and fixes. `0.x` gets no more fixes, not even security ones:
[update to `1.0`](updating.md#updating-to-100). Configurations, commands and output from `0.9` need no change.

The [security policy](https://github.com/hector-ae21/octoform/blob/v1.x/.github/SECURITY.md) says which versions
are supported. The files published with `1.0.0` announced one more year for `0.x`. That is no longer so.
