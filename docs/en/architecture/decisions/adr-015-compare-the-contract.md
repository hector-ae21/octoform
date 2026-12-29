---
title: "ADR-015: Compare every change with the recorded contract"
description: Why the public contracts of 1.0 are recorded as files, and a test fails when a change would break one of them.
nav: ADR-015 Compare the contract
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `1.0.0` |
| Decision date | 2026-12-25 |

## Context

`1.0.0` [promises](../../releases/compatibility.md) that the configuration, the commands, the output and the
library keep working in every `1.x`. A promise that only people check is broken by accident: a renamed
field or a narrower type looks harmless in a review.

## Decision

The contracts of `1.0.0` are recorded as files in the repository. A test builds them again from the code,
compares both, and fails when something that worked would stop working.

- **It compares the meaning, not the text.** A new optional key passes. A new required one does not.
- **Input and output are read in opposite directions.** A setting may accept more, and a result may not
  leave out what it had.
- **An accepted change is written down.** It needs an entry with its reason, and is still reported.

## Consequences

- A change that breaks a contract is seen in the pull request that makes it.
- A new value in a result is reported too, and somebody has to decide whether it is safe.
- The meaning of a setting is not in these files. The
  [upgrade tests](../requirements/supplementary-specification.md#compatibility) cover it by planning old
  configurations.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Compare the files byte by byte | Every addition would fail, and people would learn to update the file without reading |
| Rely on the version number of the schema | It says that something changed after somebody noticed |
| Check only the exported types | The configuration, the commands and the output have no type that a user compiles against |

## Evidence

- [`docs/compatibility.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/docs/compatibility.md), the promise in the repository
- [`test/contract.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/contract.test.ts), the comparison
- [`test/fixtures/contract/1.0/`](https://github.com/hector-ae21/octoform/tree/v1.0.0/test/fixtures/contract/1.0), the recorded contracts
