# 3. A command that changes desired state edits the configuration first

- Status: accepted
- Date: 2026-12-25
- Applies from: 0.9.0

## Context

Until 0.8.0 the only way to change desired state was to edit the YAML and run
`apply`. For one small change that is slow, and somebody in a hurry changes GitHub
by hand instead. The file is then wrong, and the next `apply` undoes the change.

A command that makes the change can keep both sides together. It also adds a risk
that Octoform did not have: writing a file that people maintain, with comments, an
order and a style of their own, and that may be shared between repositories and
accounts.

## Decision

**One namespace writes the configuration: `octoform edit`.** `plan`, `apply` and
`config validate` still never write it. What happens once, such as inviting a person
or running a workflow, is not desired state and stays in `octoform ops`.

**The file first, then GitHub.** A command computes the edit in memory, checks that
the result is a valid configuration, plans it, shows the difference in the file and
the changes on GitHub together, and asks once. Then it writes the file and applies.
If it stops in between, or GitHub refuses the change, the file says what was wanted
and the next `plan` shows what is missing. In the opposite order, a file that could
not be written would leave GitHub ahead of it, and the next `apply` would undo the
change.

**Only the text of the value changes.** The edit replaces, inserts or removes the
lines of that value. Comments, order, quoting and line endings elsewhere stay as they
are. The result is parsed again and has to be the old configuration plus the edit.
Otherwise nothing is written.

**Only what belongs to one repository or one organization is edited.** `defaults`,
`types`, `policies` and what several accounts share reach further than the command
says. The command names the file and the key, and a person edits them.

**The edit has to mean what it says.** Layers combine, so writing a value is not
enough: a list in a repository hides the inherited one, and another file can override
the value. The resolved configuration may differ only in the key that was edited.

**Only the changes that the edit causes are applied.** A difference that was already
pending is counted and left for `apply`. A change that waits for a pending one is not
made.

**A pending difference is not taken along.** GitHub takes some objects, such as a team
or a ruleset, in one request, so an edit of one field would also apply what was already
pending on the others. The command stops and says to run `plan` and `apply` first.

**GitHub is read again after a question.** The answer can take long. When the edit
would no longer cause the same changes, nothing is written. With `--yes` there is no
question, and no second reading.

**An imported file is named as one.** Another configuration may import it too, and the
command cannot know. It says so, and `--format json` reports `imported`.

**The file is refused if it changed while the command ran.** Uncommitted edits are
accepted: the command keeps them, and shows the lines it changes.

**`--no-yaml-sync` leaves the file alone.** The command then says that the next `apply`
can undo the change.

## Consequences

- Running a command again changes neither the file nor GitHub.
- A value that goes through an anchor, an alias or a merge key has to be edited by
  hand.
- Taking somebody out of a list that is not `authoritative` is refused. The name would
  leave the file, and the person would keep the access.
- A ruleset cannot be deleted, because the configuration has no way to say it.

## Alternatives considered

- **Writing the file after GitHub.** The usual order of a command line tool, and the one
  that loses the change when the second step fails.
- **Parsing and writing the whole document again.** Less code, and it reformats lines
  that nobody asked to change.
- **Editing the layer the value comes from.** It would turn a change of one repository
  into a change of all that share the layer.
- **Refusing uncommitted edits.** It would stop the second command in a row, and need git
  to run.
