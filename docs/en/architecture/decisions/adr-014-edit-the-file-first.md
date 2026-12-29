---
title: "ADR-014: Edit the configuration first, and then GitHub"
description: Why octoform edit writes the configuration file before it changes GitHub, and only the lines of one setting.
nav: ADR-014 Edit the file first
---

| Attribute | Value |
| --- | --- |
| Status | In force in `1.0.0` |
| First public evidence | [`CHANGELOG.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/CHANGELOG.md), `0.9.0` |
| Decision date | 2026-12-25 |

## Context

For one small change, editing a file and running `apply` is slow. Somebody in a hurry changes GitHub by
hand instead. The file is then wrong, and the next `apply` undoes the change.

A command can make the change in both places. It then writes a file that people maintain, with their
comments and their order, and it can stop between the two writes.

## Decision

`octoform edit` is the command that writes desired state. `plan`, `apply` and `config validate` never
do.

- **The file first.** The edit is validated and planned in memory, shown and confirmed. Then the file is
  written, and then GitHub.
- **Only the lines of the setting.** The text is edited in place. The result is read again, and has to
  equal the old configuration plus the edit.
- **Only one repository or one organization.** `defaults`, `types` and `policies` reach further than the
  command says, so a person edits them.
- **Only the changes the edit causes.** What was pending before is counted, and left for `apply`.

## Consequences

- After any failure the file says what was wanted, and `plan` shows what is missing.
- Running the command again changes nothing.
- A value written through an anchor, an alias or a merge key has to be edited by hand.
- A setting whose pending difference shares a request with the edit has to be applied first.
- A ruleset cannot be deleted with a command, because the configuration cannot say it.
- GitHub is read again after a question, because the answer can take long. With `--yes` there is no
  question and no second reading.
- An imported file may be shared with another configuration, so the command says it, and
  `--format json` reports `imported`.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Write the file after GitHub | When the second write fails, the next `apply` undoes the change |
| Read and write the whole document | It reformats lines that nobody asked to change |
| Edit the layer the value comes from | A change of one repository becomes a change of all that share the layer |
| Refuse a file with uncommitted changes | The second command in a row would fail, and Git would be required |

## Evidence

- [`docs/decisions/0003-editing-the-configuration.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/docs/decisions/0003-editing-the-configuration.md), the record in the repository
- [`src/commands/edit.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/edit.ts), the order of the steps
- [`src/config/edit/text.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/edit/text.ts), the editor of the text
- [`scripts/verify-source-policy.mjs`](https://github.com/hector-ae21/octoform/blob/v1.0.0/scripts/verify-source-policy.mjs), which keeps the other commands from writing the configuration
