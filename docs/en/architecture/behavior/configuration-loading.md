---
title: Configuration loading
description: Follow Octoform configuration paths through recursive imports, composition, and validation.
---

Loading converts a graph of YAML documents into one normalized `Config` before
repository discovery begins.

![UML activity diagram of path resolution, recursive imports, seed paths, composition, credential, owner, type and seed checks, and normalized output](../../../_assets/diagrams/configuration-loading.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/configuration-loading.puml)

## Invariants

- Import paths and file seed sources resolve relative to their declaring file.
- Imports compose in declaration order; the declaring document overlays them.
- A preset may omit the account, but the resolved root must name at least one:
  either a single `owner`, or an `owners` map, which needs `version: 1`. Two files
  that name different single owners are refused.
- Beside `owners`, a `repos` block belongs inside an account. At the root it is
  refused, because a bare name would not say whose repository it is.
- Every key is checked against the known shape; an unknown one is reported with
  the closest known name.
- A key or a value shaped like an issued credential is refused, and the message
  does not repeat it.
- Every named policy that a layer uses must be declared, without cycles.
- A seed file must be a readable regular file. Its real path lies inside the directory of the
  file that declares it, and outside `.git`.
- A name that is `.` or `..`, and a file path with such a segment, is refused
  where a request would [carry it](../../configuration/index.md#names-and-paths).
- An imported file must end in `.yml`, `.yaml` or `.json`.
- Circular imports fail with the active chain rather than recursing silently.
- Explicit repository types must name entries present under `types`.
- Any loading failure occurs before GitHub reads or writes, and exits `2`.

The loader resolves documents, not repository policy. Defaults, types, and
named repository fields remain distinct until
[policy resolution](policy-resolution.md).
