# 1. One adapter per resource family

- Status: accepted
- Date: 2026-12-24
- Applies from: 0.6.0

## Context

Octoform manages about twenty families of GitHub resources: repository settings,
labels, rulesets, teams and so on. Up to 0.5.1 each family was spread over the
same few files: what to read in `github/client.ts`, what to compare in
`core/plan.ts` or `core/organization.ts`, what to send in `github/apply.ts`, and
what waits for what in `core/dependencies.ts`.

Adding a family meant editing all of them, and nothing failed when one was
forgotten. Two of the defects corrected in 0.5.1 had that shape: a family that
was planned and never applied from a saved plan, and one that was accepted by
the configuration and never planned.

The next releases add many more families, so the cost and the risk both grow.

## Decision

A family is one adapter in a folder of its own, plus one entry in a registry.
Everything that iterates over families iterates over the registry.

An adapter states:

| Member | Answers |
| --- | --- |
| `id` | What the family is called in code and in tests |
| `scope` | Whether it belongs to a repository or to an organization |
| `keys` | Which plan keys are its own, exact or by prefix |
| `declared` | Which part of a policy it reads, or nothing when the policy is silent |
| `observe` | What GitHub holds now, asking only when something is declared |
| `plan` | Which changes close the difference. Pure: no request, no clock |
| `apply` | How its changes are sent, with one outcome for each |
| `sequence` | Optional. The order it writes its changes in, when the plan's is not it |
| `applyAcrossRepositories` | Optional. How changes of several repositories share a request |
| `after` | Which families have to finish first |
| `requires` | Which of its changes cannot be attempted when another one failed |

The rules that hold for every adapter:

1. `plan` receives everything it needs. It never talks to GitHub.
2. What could not be read is `UNREADABLE`, never an absent value, and a change
   that depends on it is blocked with the reason. The exception is a read that
   only tells what a change would break, as the workflow files do for a default
   branch rename or for code scanning default setup: the change is planned with
   a warning.
3. A write sends back what GitHub would otherwise reset, including what octoform
   does not model.
4. Every change handed to `apply` comes back with exactly one outcome.
5. A payload is plain JSON, so a saved plan carries all that `apply` needs.
6. Every plan key belongs to exactly one adapter. The registry refuses two
   owners for a key, and a test refuses a key without one.

The registry decides the order. Families run in registry order, moved only as
far as `after` requires, so the same plan always sends the same requests in the
same order. A cycle or an unknown name in `after` is refused when the registry
is built.

There is one order, and it is the write order: a plan lists the changes in the
order they will be applied.

An owner is applied in one place: the organization, then what several
repositories can share a request for, then each repository. A family of
repositories can require a change of the organization: a rule whose `requires`
starts with `organization.`. Where both sides of such a rule end with `.`, a
change waits for the organization change of the same name, and is blocked when
that one is not applied.

A family may have an owner-wide step, for changes of several repositories that
can share a request. It runs before any repository and takes only changes that
wait for nothing in their repository and that nothing there waits for. The
engine guarantees one outcome for each, as everywhere else.

Types that the library already exports, `RepoDetail`, `OrganizationState` and
`Change` among them, stay as they are. What an adapter observes is its part of
those objects.

## Consequences

- A new family needs its folder and one registry entry. A sample family in the
  tests proves it, and fails if anything else has to change.
- One conformance suite runs against every registered adapter, so a new one
  cannot be merged without it.
- The migration changes no behavior, with one exception: the order a plan lists
  changes in follows the write order. Otherwise the recorded plans and requests
  in `test/golden` stay the same, and a family moves without any other change
  to it.
- An adapter never holds a secret value in a change. How one is named, read and
  kept out of the output is the subject of
  [decision 2](0002-secret-values.md).
- Some families share one request: most repository settings travel in a single
  `PATCH`. They are one adapter that owns several groups of keys, because
  splitting them would cost requests and lose the shared outcome.
- Classic branch protection and repository rulesets are one adapter, since one
  branch must not be governed by both and the refusal reads both.

## Alternatives considered

- **Keep the modules and write a checklist.** Nothing fails when a step is
  missed.
- **Classes with inheritance.** The families share a contract, not an
  implementation. Plain objects that satisfy an interface are enough, and are
  easier to test one function at a time.
- **Plugins loaded at run time.** Nobody has asked for third-party families, and
  loading code from a configuration that holds an administrator's token is a
  risk that would need its own decision.
