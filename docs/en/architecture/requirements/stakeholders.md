---
title: Stakeholders
description: Who has a stake in Octoform 1.x, what concerns them, and which requirement answers each concern.
---

A stakeholder has an interest in the outcome. An [actor](actors-and-use-cases.md)
exchanges something with the system. Some stakeholders are also actors; others
never run a command and still depend on what one does.

## Stakeholders and concerns

| Stakeholder | Acts as | Main concern | Answered by |
| --- | --- | --- | --- |
| Maintainer of several repositories | Policy author, repository operator | One policy for all of them, without fighting settings changed on purpose | [BR-01](supplementary-specification.md#business-rules), [BR-03](supplementary-specification.md#business-rules) |
| Organization owner | Policy author, repository operator, change reviewer | A change that reaches the whole organization is seen before it is made, and does not lock everybody out | [SAF-06, SAF-08](supplementary-specification.md#safety) |
| Reviewer of a change | Change reviewer | What is executed is what was approved | [SAF-05](supplementary-specification.md#safety) |
| Platform or CI engineer | Automation workflow | Exit classes and output that a job can rely on, without prompts | [USA-01, USA-02](supplementary-specification.md#usability) |
| Security team | None | Least privilege, no credential in files or output, and evidence of what happened | [Security requirements](supplementary-specification.md#security), [trust and data flow](../trust/trust-and-data-flow.md) |
| Repository contributor | None | Settings, access and branch rules do not change without a reason somebody can point to | [BR-04](supplementary-specification.md#business-rules), [UC-06](use-cases/plan-changes.md) |
| Organization member, or person invited | None | Membership changes are deliberate, not the side effect of a line in a file | [BR-13](supplementary-specification.md#business-rules), [ADR-007](../decisions/adr-007-membership-outside-the-plan.md) |
| Developer of an integrating application | Integrating application | A typed interface that is documented and stable in every `1.x`, and whose deprecated parts name their replacement | [SUP-05](supplementary-specification.md#supportability) for the documentation, [COM-07](supplementary-specification.md#compatibility) for the stability. |
| Octoform maintainer and contributors | None | The code stays free of special cases, and a change in GitHub's API is noticed | [SUP-01, SUP-04](supplementary-specification.md#supportability) |

GitHub is not a stakeholder here. It is the governed system and the supporting
actor behind every use case that needs the network.

## Where concerns pull apart

| Tension | How the product settles it |
| --- | --- |
| The operator wants the run to finish; the organization owner wants certainty | A change that cannot be proven safe is blocked, and the rest continues |
| Automation cannot answer a prompt; the reviewer wants a decision | `--yes` replaces the prompt, `--allow-destructive` authorizes removals, and a saved plan carries the decision |
| The author wants short files; the reader wants to know what applies | Layers and named policies keep files short; `inspect config` prints the result, without saying which layer each value came from |
| The security team wants narrow tokens; the operator wants one that always works | Missing classic scopes are named before the run. For other tokens the evidence is GitHub's own refusal. |
