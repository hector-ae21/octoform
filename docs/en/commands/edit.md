---
title: octoform edit
description: Change one setting in the configuration file and on GitHub with a single Octoform command.
nav: Edit
---

`edit` makes one change in two places: it writes the setting in your configuration file, and then
applies it to GitHub. You see both before you confirm.

> [!NOTE]
> **Available since 0.9.0**
>

```console
octoform edit set features.wiki false --repo example-service
octoform edit unset repo.homepage --repo example-service
octoform edit team add --team platform --user example-person
octoform edit access grant --repo example-service --team platform --permission write
```

## What happens

1. Octoform finds the file that holds the setting, and prepares the edit without saving it.
2. It checks that the edited configuration is valid, and plans it.
3. It shows the lines of the file that change and what changes on GitHub. It asks once.
4. It writes the file.
5. It applies the changes to GitHub.

```text
File: octoform.yml
@@ -11,4 +11,7 @@
     labels:
       - { name: bug, color: "d73a4a" }
+    access:
+      teams:
+        platform: write

1 change(s) to apply:
Risk: 0 normal, 1 sensitive, 0 destructive.

  example-service
    [sensitive] access.teams.platform: (unset) -> write
```

Only the lines of that setting change. Your comments, order and quotes stay as they are. When the
change replaces something that holds comments, Octoform says how many are lost before it asks.

**Only what the edit causes is applied.** If the file and GitHub already differed in something else,
Octoform counts those changes and leaves them for [`apply`](apply.md). When GitHub takes both in one
request, as it does for the settings of one team or one ruleset, the edit is refused: apply what is
pending first.

## Choose a command

| You want to | Command |
| --- | --- |
| Set or stop managing any setting | [`edit set`, `edit unset`](#edit-set-and-edit-unset) |
| Change a team or who is in it | [`edit team`](#edit-team) |
| Give or take an organization role | [`edit role`](#edit-role) |
| Give or take access to a repository | [`edit access`](#edit-access) |
| Set a custom property, or define one | [`edit property`](#edit-property) |
| Add or change a ruleset | [`edit ruleset`](#edit-ruleset) |
| Change `defaults`, `types` or `policies` | The file, by hand, and then [`apply`](apply.md) |

The command works on one account. If the configuration declares several, name one with `--owner`.

## `edit set` and `edit unset`

With `--repo`, the key is one of that repository. Without it, the key is one of the organization.

```console
octoform edit set merge.squash true --repo example-service
octoform edit set 'labels[good first issue].color' 7057ff --repo example-service
octoform edit set members.base_permission read --owner example-org
octoform edit set rulesets --from rulesets.yml --repo example-service
```

- **The key** is the path in the file, with dots. Write the name of a list entry, or a name that
  has a dot in it, between brackets.
- **The value** is read as YAML: `true` is a boolean and `'true'` is text. Quote text that YAML
  reads as something else, such as a color made of digits: `"'000000'"`. A text with `#` or `&` that
  YAML would cut short is refused until you quote it.
- **`--from`** takes a long value from a `.yml`, `.yaml` or `.json` file.

`edit unset` removes the key from the file. GitHub keeps the value it has, unless `defaults` or the
type of the repository declare another one.

## `edit team`

| Command | What it does |
| --- | --- |
| `create --team <slug>` | Declares a team and creates it. Takes `--name`, `--description`, `--privacy` and `--parent` |
| `update --team <slug>` | Changes those fields. An empty `--description` clears it, and an empty `--parent` moves the team to the top |
| `delete --team <slug>` | Declares the team `absent`, which deletes it |
| `add --team <slug> --user <login>` | Puts one person in the team, as a member or with `--role maintainer` |
| `remove --team <slug> --user <login>` | Takes one person out |

`add` without `--role` never makes a maintainer a member. To do that, write `--role member`.

## `edit role`

```console
octoform edit role grant --role security_manager --team platform --owner example-org
octoform edit role revoke --role security_manager --user example-person --owner example-org
```

Name one `--user` or one `--team`.

> [!NOTE]
> **Taking somebody out needs an authoritative list**
>
> `team remove` and `role revoke` are refused when the list is not
> [`authoritative`](../configuration/teams.md). Without it, the name would leave the file and the
> person would keep the access. The run ends with `4`, and the file stays as it was.

## `edit access`

| Command | What it does |
| --- | --- |
| `grant --repo <name> --permission <level>` | Gives one `--user` or `--team` that level |
| `revoke --repo <name>` | Declares `none` for one `--user` or `--team`, which removes the access |

## `edit property`

| Command | What it does |
| --- | --- |
| `set --repo <name> --property <name> --value <value>` | Sets the value of a repository. Repeat `--value` for a property that takes several |
| `unset --repo <name> --property <name>` | Stops managing it. GitHub keeps the value |
| `define --property <name> --from <file>` | Defines the property for the organization |
| `delete --property <name>` | Declares it `absent`, which deletes it with all its values |

## `edit ruleset`

```console
octoform edit ruleset create --ruleset "Protect main" --from ruleset.yml --repo example-service
```

`create` adds a ruleset and `update` replaces one that is declared. Without `--repo` it is one of the
organization, which takes the `admin:org` scope. The file holds the fields of [one ruleset](../configuration/ruleset-rules.md):

```yaml
target_branches: [~DEFAULT_BRANCH]
block_deletion: true
block_force_push: true
```

There is no `delete`, because the configuration has no way to say it. Take the entry out of the file,
and delete the ruleset on GitHub.

## Without a prompt

`--yes` replaces the question. Removing something also needs `--allow-destructive`; without `--yes`,
you confirm it by typing the login of the account.

A job that uses `edit` changes the file in its own checkout. Commit that change, or the next `apply`
works from a file that does not have it. For changes that need a review, open a pull request with the
file and [apply the reviewed plan](../automation/reviewed-apply.md) instead.

## Leave the file alone

`--no-yaml-sync` applies the change and does not write the file. The next `apply` can undo it, and the
command says so. Use it for something temporary.

## When it refuses

Nothing is written, in the file or on GitHub, when:

| Situation | What to do |
| --- | --- |
| The edited configuration would not load | Correct the value |
| Another file, or a wider layer, decides the value | Edit the place that the message names |
| A list of the repository would hide the one it inherits | Set the whole list |
| The setting is in a file outside the folder of the configuration | Edit that file by hand |
| The value goes through an anchor, an alias or a merge key | Edit the file by hand |
| The setting is declared in several files | Edit them by hand |
| A change is [blocked](../reference/codes.md) | Read the reason, as in a plan |
| The file is read-only | Make it writable |
| The file changed while the question was open | Run the command again |
| GitHub changed while the question was open | Run the command again |

An imported file can be used by the configuration of another account. When the edit is in one, the
command says it. Validate the other configurations too.

## When something fails half way

The file is written first, so it always says what you wanted.

- **The file cannot be written.** Nothing was sent to GitHub.
- **GitHub refuses the change, or the command is interrupted.** The file has the new value. Run
  [`plan`](plan.md) to see what is missing and [`apply`](apply.md) to finish it, or undo the change
  in the file.

Running the same command again is safe: what is already done is not repeated.

## Exit codes

| Code | When |
| --- | --- |
| `0` | It was done, or there was nothing to do |
| `1` | You declined, or nobody answered; nothing was written |
| `2` | The command line, the value or the edited configuration is not valid |
| `3` | The token is missing, lacks a scope, or was rejected |
| `4` | The edit was refused or blocked; nothing was written |
| `5` | Something failed. The message says whether the file was written |

With `--format json`, the result has the key, the lines that changed in the file, and the outcome of
each change, with a [stable code](../reference/codes.md) when something stopped it.

## Permissions

The token needs what [`apply`](../security/credentials-and-permissions.md) needs for the same
setting. A classic token needs `repo`, and `admin:org` too for the organization.
