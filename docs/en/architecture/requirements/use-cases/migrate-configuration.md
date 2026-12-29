---
title: UC-02 migrateConfiguration()
description: Specification of the offline use case that converts a single-owner Octoform document to the multi-owner shape without losing comments.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-02 |
| Name | `migrateConfiguration()` |
| Primary actor | Policy author |
| Goal | Convert a document that names its account in a root `owner` field into the `owners` shape, as a reviewable diff |
| Precondition | A configuration file exists, resolves, and names its account in a root `owner` field |
| Successful postcondition | Every converted file has been shown, or written in place with comments and ordering preserved |
| Failure postcondition | No file is written; the reason is reported and the run exits `2` |
| Command | `octoform config migrate` |

## Specification diagram

![UML state diagram specifying the migrateConfiguration conversation](../../../../_assets/diagrams/uc-migrate-configuration.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-migrate-configuration.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Policy author | Asks to convert a file that names its account in a root `owner` field |
| 2 | Octoform | Reads the document, and refuses one that already declares `owners` or names no `owner`: there is nothing to migrate |
| 3 | Octoform | Looks for imported files that declare `repos` at their root, and converts them along with the named file |
| 4 | Octoform | Prints every converted file and changes nothing, because previewing is the default |
| 5 | Policy author | Keeps the preview, or asks for `--write` |
| 6 | Octoform | Checks every file for uncommitted changes, then writes all of them, preserving comments, ordering, and formatting |

## Why turn 3 exists

A `repos` block at the root of an imported file is accepted beside `owner` and
rejected beside `owners`, because a bare repository name identifies nothing once
more than one account can be in scope. Converting the named file alone would
therefore produce a configuration that no longer loads.

The use case converts those imports too: their `repos` block moves under the
same account. An import that declares both `owners` and a root `repos` is refused
and named, because nothing in it says which account those repositories belong to.

Imports that keep repositories out of their root — declaring `types`,
`classify`, `audit` or `defaults` instead — are left as they are.

> [!NOTE]
> **This changed in 0.5.0**
>
> In `0.4.1` the use case refused a configuration with such an import and named
> the files to move by hand.

## Why previewing is the default

The conversion rewrites a file the author is expected to keep under version
control. Defaulting to a preview means the destructive form has to be asked
for, and the tool refuses `--write` when any of the files has uncommitted changes in a
git working tree. All of them are checked before the first one is written.
Outside a working tree there is nothing to check, and the run says so. When `git`
cannot be run or fails, the files cannot be checked, and nothing is written.

## Why migration is optional

A single-owner file keeps its exact meaning in this release and produces the
same plans. The conversion is offered because the multi-owner shape is where
the rest of the release's features live, not because the old shape has been
deprecated.

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingConversion` | The author has asked, nothing has been read | Establish whether conversion applies at all |
| `CheckingImports` | Imported files are being examined | Find every file that has to move with the named one |
| `Previewing` | The converted document is being presented | Show the whole result, write nothing |
| `Deciding` | The author is choosing whether to commit to it | Leave the decision with the author |

## Connection with the operator context

- `NO_CONFIGURATION` → `migrateConfiguration()` → `CONFIGURATION_RESOLVED`
- `NO_CONFIGURATION` → `migrateConfiguration()` → `NO_CONFIGURATION` when there
  is nothing to convert, a file cannot be converted, or `--write` is refused

The use case includes [`validateConfiguration()`](validate-configuration.md): a document that does not
resolve cannot be converted, because the conversion has to know what it means.

## Vocabulary

**Policy author** asks, reviews, commits.
**Octoform** resolves, reports, previews, converts. It moves blocks; it does
not re-serialize, because re-serializing would discard the comments that make
a configuration reviewable.

## References

- [`octoform config`](../../../commands/config.md)
- [Document composition](../../../configuration/document-composition.md)
- [`validateConfiguration()`](validate-configuration.md)
