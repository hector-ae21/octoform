---
title: Scheduled compliance audit
description: Run a recurring compliance report with a configuration that declares no mutable policy.
nav: Scheduled audit
---

This root configuration is designed for a recurring observational workflow. It
checks public metadata while leaving all repository settings unmanaged.

## Configuration

```yaml title="octoform.yml" file="_examples/self-audit/octoform.yml"
# A read-only configuration suitable for a scheduled compliance report.
# It declares audit rules and nothing else: no defaults, no types, no repos.
# That is the point — `audit` is the one command that cannot change anything,
# and a configuration with no policies in it cannot become an `apply` that
# does something nobody reviewed, however it is invoked.
#
# This is also the answer to "what does a read-only configuration look like",
# which is worth having as an example in its own right: auditing a fleet you
# are not ready to reconfigure yet is the sensible way to start.
#
# `sample-maintainer` is fictitious. Replace it with the personal account or
# organization whose repositories the token is allowed to inspect.
owner: sample-maintainer

audit:
  # No require_type: this account has no custom properties (they are an
  # organization feature) and does not classify its repositories, so asking
  # for a type would report every single repository as a finding forever.
  require_description:
    visibility: public
  require_topics:
    visibility: public
  max_topics: 8
```

## Automation boundary

Use the `audit` command with a credential that can read only the repositories
and metadata required by the report. Store the token in the automation
platform's secret store and avoid printing environment variables or raw API
responses.

The [CI/CD automation guide](../automation/index.md) provides a complete
scheduled workflow and explains failure handling, credential selection, and
protected apply as a separate trust boundary.

## Expected result

The command reports repositories missing public descriptions or topics and
repositories exceeding the topic limit. It does not propose changes to repair
those findings.
