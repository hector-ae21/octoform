# What stays the same in `1.x`

From `1.0.0`, a new minor or patch version of the same major does not break what
is listed here. A change that would break it waits for the next major version.

| Contract | What you can rely on |
|---|---|
| Configuration, `version: 1` | A file that loads keeps loading, and means the same. New keys are optional. |
| Commands and options | They keep their names, their values and their defaults. |
| Exit statuses | `0` to `5` keep their meaning. |
| JSON output, `schemaVersion: 2` | A field keeps its name, its type and its meaning. |
| Codes, such as `config.invalid` | A code is never used for something else. |
| Library | What the package root exports keeps its name and accepts the same arguments. |

`reference/` holds these contracts as files, and a test compares each change with
the ones recorded for `1.0.0`.

Since `1.6.0`, running with no arguments shows the help with exit status `0`; before,
it was a usage error with exit status `2`.

## What can be added

A minor version can add keys, commands, options, output fields, codes, exports and
members of a type that Octoform returns. A program that reads the output should
ignore a field it does not know, and treat an unknown code by the exit status.

## What is not covered

- **Text written for people**: messages, reports, prompts and their layout. Use
  `--format json` and the codes in a script.
- **A saved plan in another version.** The version that saved a plan is the one that
  applies it. Any other refuses it.
- **Which requests are sent to GitHub**, how many, and in what order.
- **Files inside the package** that the package root does not export.
- **What GitHub decides.** When GitHub removes or changes a setting, Octoform follows
  in a minor version, and the changelog says so.

Three more changes can arrive without a major version:

- **A security fix** can refuse something that was accepted when accepting it is the
  problem.
- **A bug fix** can change a result that contradicted the documentation.
- **A Node.js version** can stop being supported in a minor version, once Node.js has
  ended its support.

## How something is retired

1. A minor version announces it in the changelog and, where it can, warns when it is
   used. It keeps working.
2. The next major version can remove it. The changelog says what to use instead.

## Support of older versions

The newest `1.x` gets features and fixes. `0.x` gets no more fixes: update
to `1.x`. [SECURITY.md](../.github/SECURITY.md) explains how
the branches and the npm tags show which versions are supported.
