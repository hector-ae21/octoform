---
title: UC-17 inspectApps()
description: Specification of the read-only use case that lists the GitHub Apps installed in an organization.
---

## Use-case information

| Attribute | Value |
| --- | --- |
| Identifier | UC-17 |
| Name | `inspectApps()` |
| Primary actor | Repository operator |
| Goal | Know which GitHub Apps can act in the organization, and with which permissions |
| Precondition | The selected account is an organization; the token can read its installations |
| Successful postcondition | Every installation is reported; nothing is changed |
| Failure postcondition | The reason is reported; a partial list is never presented as complete |
| Command | `octoform inspect apps` |

## Specification diagram

![UML state diagram specifying the inspectApps conversation](../../../../_assets/diagrams/uc-inspect-apps.svg)

[Open the PlantUML source](../../../../_assets/diagrams/sources/uc-inspect-apps.puml)

## Detailed conversation

| Turn | Party | Exchange |
| --- | --- | --- |
| 1 | Repository operator | Asks which apps are installed |
| 2 | Octoform | Reads every installation of each selected organization |
| 3 | Repository operator | Receives, for each app, the repositories it reaches, its permissions, its events, and whether it is suspended |

## What it is for

An app with write permissions can undo what a policy sets, or do what no policy allows. Octoform
does not install, change or remove apps: the list is there to be reviewed.

## How it ends

| Exit | Meaning |
| --- | --- |
| `0` | The list was printed |
| `2` | The account is personal |
| `3` | There is no token, it lacks a scope, or GitHub refused it |
| `5` | GitHub failed |

## Internal states

| State | Description | Responsibility |
| --- | --- | --- |
| `RequestingInventory` | The operator has asked | Establish that the account is an organization |
| `Listing` | The installations are being read | Read every page before anything is printed |

## Connection with the operator context

- `CONFIGURATION_RESOLVED` → `inspectApps()` → `INSTALLATIONS_REPORTED`
- `CONFIGURATION_RESOLVED` → `inspectApps()` → `CONFIGURATION_RESOLVED` when the account is
  personal or the installations cannot be read

## Vocabulary

**Repository operator** asks, receives.
**Octoform** reads, reports. It changes nothing.

## References

- [`inspect apps`](../../../commands/inspect.md#inspect-apps)
- [Run as a GitHub App](../../../automation/github-app.md)
