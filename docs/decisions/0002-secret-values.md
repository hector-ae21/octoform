# 2. Secret values come from the environment of the run

- Status: accepted
- Date: 2026-12-24
- Applies from: 0.7.0

## Context

GitHub Actions secrets are part of how a repository is governed, but they do not
fit the way the other families work:

- GitHub returns the name of a secret and when it was last set, never its value.
  A plan cannot compare what is declared with what is stored.
- The value cannot be in the configuration, which is reviewed, committed and
  copied into saved plans.
- A configuration can be changed by somebody who may not read the secrets of the
  job that applies it.

## Decision

**A secret names an environment variable, and only one that is meant for it.**
`from_env` accepts names that start with `OCTOFORM_SECRET_` and nothing else. The
prefix is the permission: whoever sets up the job decides which values Octoform
may send, and a change in the configuration cannot send another variable of the
job, such as a cloud key or the GitHub token, to a repository. The name is
checked when the configuration loads and again when the value is read, because a
saved plan can be edited.

**A literal is refused, and the error does not repeat it.**

**What GitHub does tell decides whether there is a change.** A missing secret is
set. One that exists is left alone. `updated_since` states the date from which
the stored value must have been set: an older one is set again. Rotating a secret
is therefore a visible change of the configuration, and it ends: after the run the
secret is newer than the date.

**A plan never reads the variable.** It prints the name of the variable, and a
saved plan holds only that name. `apply` checks that each variable is there before
it asks for confirmation. A missing or empty one blocks its own change.

**The value stays inside one object.** It prints and serializes as `[secret]`, and
only the encryption takes the text out of it. It is encrypted with the public key
of the repository or environment just before it is sent, in the form GitHub asks
for. As a second barrier, everything Octoform prints is searched for the values it
has read.

**A secret waits for the protection of its environment.** When the same run changes
who reviews an environment or what may deploy to it, the secret is sent only after
all of that is in place, and not at all if any of it is blocked or fails.

## Consequences

- A secret changed by hand on GitHub is not noticed. Only its date is visible, and
  a newer date is not an error.
- A secret set today is not set again by a date of today. A time can be written
  instead: `updated_since: 2026-12-24T15:30:00Z`.
- A value shorter than four characters is not searched for in the output, since
  replacing it would damage unrelated text. The first barrier still holds.
- `libsodium-wrappers` is a new runtime dependency. It is loaded only when a secret
  is written.
- A change can carry the name of the variable it needs, in `valueFrom`. A family
  added later uses the same field, and gets the check and the messages with it.

## Alternatives considered

- **Any environment variable.** Simpler to write, and it turns the right to edit
  the configuration into the right to read every variable of the job.
- **Files, commands or a function of the caller as sources.** Each one is a way to
  read something else from the machine. They can be added when somebody needs one.
- **A hash of the value to detect changes.** It would have to be stored somewhere,
  and Octoform keeps no state. Published, it would help to guess a weak value.
- **Setting every secret on every run.** The plan would never be empty, and a
  reviewer could not tell a rotation from noise.
