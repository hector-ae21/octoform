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
| `after` | Which families have to finish first |
| `requires` | Which of its changes cannot be attempted when another one failed |

The rules that hold for every adapter:

1. `plan` receives everything it needs. It never talks to GitHub.
2. What could not be read is `UNREADABLE`, never an absent value, and a change
   that depends on it is blocked with the reason.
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

Types that the library already exports, `RepoDetail`, `OrganizationState` and
`Change` among them, stay as they are. What an adapter observes is its part of
those objects.

## Consequences

- A new family needs its folder and one registry entry. A sample family in the
  tests proves it, and fails if anything else has to change.
- One conformance suite runs against every registered adapter, so a new one
  cannot be merged without it.
- The migration changes no behavior. The recorded plans and requests in
  `test/golden` stay the same, byte for byte, and a family moves without any
  other change to it.
- Redaction is not part of the contract yet. No family carries a secret today;
  it is added before the first one that does.
- Some families share one request: most repository settings travel in a single
  `PATCH`. They are one adapter that owns several groups of keys, because
  splitting them would cost requests and lose the shared outcome.

## Alternatives considered

- **Keep the modules and write a checklist.** Nothing fails when a step is
  missed.
- **Classes with inheritance.** The families share a contract, not an
  implementation. Plain objects that satisfy an interface are enough, and are
  easier to test one function at a time.
- **Plugins loaded at run time.** Nobody has asked for third-party families, and
  loading code from a configuration that holds an administrator's token is a
  risk that would need its own decision.
