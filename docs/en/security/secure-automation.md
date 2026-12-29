---
title: Secure automation
description: Separate untrusted planning from authorized Octoform mutation in CI/CD workflows.
---

A secure workflow treats planning and mutation as separate authorization
boundaries. Pull requests can validate configuration and produce read-only
evidence; a protected job decides whether write credentials may be used.

## Required controls

An apply workflow should have:

- no pull-request access to write credentials;
- reviewed and pinned dependencies;
- manual dispatch or another explicit authorization event;
- a protected environment with required reviewers;
- exact repository and type selection;
- concurrency preventing overlapping apply jobs;
- minimal log and artifact retention;
- a new read-only plan after any failure.

See [CI/CD automation](../automation/index.md) for supported examples
and for how one job hands a reviewed plan to another.

## Threats and mitigations

| Threat | Primary mitigation |
| --- | --- |
| Malicious policy change | Protected branch, CODEOWNERS, and reviewed diff |
| Pull request exfiltrates a token | No apply secrets or write permissions in pull-request workflows |
| Token can see too many repositories | Fine-grained repository selection; for read-only jobs, a GitHub App installation scope |
| Unreadable state causes overwrite | Planning block; never infer an absent value |
| Concurrent applies race | Owner and repository concurrency group |
| Plan becomes stale | `apply --plan` refuses it; re-plan after a refusal or a failure |
| Public logs reveal private inventory | Private workflows, private artifacts, and sanitized support reports |
| Preset or seed path reads a private file of the job | Only YAML and JSON are imported, and a seed file has to be inside the folder of its configuration |
| Dependency compromise | Exact Octoform patch, lockfiles, provenance, and dependency review |

## Plan freshness

There are two ways to make sure that what runs is what was reviewed:

- **Apply a saved plan.** `plan --out` writes the plan, a person reviews it, and
  [`apply --plan`](../commands/apply.md#applying-a-saved-plan) applies exactly
  that. It refuses the file when the configuration, the account, the Octoform
  version or the state on GitHub is no longer what was reviewed.
- **Review the run itself.** Without `--plan`, `apply` plans again and shows the
  result before asking. Review the plan displayed by that authorized run.

Pass `--config` beside `--plan`, so that the file cannot choose another configuration.

A saved plan is not signed. It detects a world that changed, not somebody who
can rewrite the file, so protect the artifact, the configuration revision and
the apply environment alike.

Use [Incidents and recovery](incidents-and-recovery.md) when a workflow fails
after one or more mutations have succeeded.
