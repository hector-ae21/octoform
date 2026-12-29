---
title: Release pipelines
description: Understand the immutable Octoform package releases and how the documentation is published.
---

The publication of the application is automated, and the exact package version identifies an
immutable executable.

## Application release

![UML sequence diagram of an application release: reviewed merge, checked and tagged version, executables built for each platform, trusted publishing to npm, a GitHub Release and the container image](../../../_assets/diagrams/release-pipelines.svg)

[Open the PlantUML source](../../../_assets/diagrams/sources/release-pipelines.puml)

The full verification runs on every pull request, on Node.js 22, 24 and 26. A
reviewed merge to the version branch then checks the release metadata and creates
an annotated tag. The release workflow starts on that tag: it checks that the tag
matches the package version, that the version was not published from another
commit, and that the generated reference files are current. It then builds and
tries the executable of each system and processor on a runner of its own; all of
them have to succeed before anything is published. It publishes to npm through
OIDC trusted publishing with provenance, creates the GitHub Release, and attaches
the executables and the reference files with their checksums. After npm, it
builds the image for `linux/amd64` and `linux/arm64` and pushes it to GitHub
Container Registry and then to Docker Hub.

## Documentation

The documentation lives in [`docs/`](https://github.com/hector-ae21/octoform/tree/HEAD/docs) of the same repository, in English and Spanish. It
is checked in every pull request and published at <https://docs.harrechea.dev/octoform/>. The site
shows the current version.

See [Releases](../../releases/index.md) for the reader-facing version contract.
