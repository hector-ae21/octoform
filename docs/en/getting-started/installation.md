---
title: Install Octoform
description: Install a verified Octoform 1.x patch from npm, with Homebrew or Scoop, as an executable or as a container image.
---

Choose the `MAJOR.MINOR` documentation line that matches the package, then pin
an exact patch. This page currently verifies `1.6.1`; the
[changelog](../releases/changelog.md) identifies when patch-specific guidance
begins to apply.

## Choose an invocation model

<!-- tabs -->

#### npm

Octoform `1.x` requires Node.js 22 or newer. Use a supported Node.js release in
local development and automation.

```console
node --version
npm --version
```

<!-- tabs -->

#### Run without installing globally

Use this for evaluation, CI jobs, and occasional administration:

```console
npx --yes @hector21/octoform@1.6.1 --help
```

#### Install in a project

Use this when a repository owns its governance automation and lockfile:

```console
npm install --save-dev --save-exact @hector21/octoform@1.6.1
npx octoform --help
```

#### Install globally

Use this for an administrator-controlled workstation where global package
updates are deliberate:

```console
npm install --global @hector21/octoform@1.6.1
octoform --help
```

<!-- /tabs -->

To update, use the same command with the newer version.

#### Homebrew

*Available since 1.5.0.* For macOS and Linux. It does not need Node.js. On Linux
it installs the executable, with the [requirements](#linux-executables) below.

```console
brew install hector-ae21/tap/octoform
octoform --version
```

To update:

```console
brew update
brew upgrade hector-ae21/tap/octoform
```

#### Scoop

*Available since 1.5.0.* For Windows. It does not need Node.js.

```console
scoop bucket add hector-ae21 https://github.com/hector-ae21/scoop-bucket
scoop install hector-ae21/octoform
octoform --version
```

To update:

```console
scoop update
scoop update octoform
```

#### Executable

*Available since 1.5.0.* It does not need Node.js. Each
[release](https://github.com/hector-ae21/octoform/releases) has one archive for
every system (`linux`, `macos`, `windows`) and processor (`x64`, `arm64`), and a
`SHA256SUMS` file. Download the archive of your machine and `SHA256SUMS` into the
same folder, check the archive and unpack it. Change the file name to the system
and processor that you downloaded.

<!-- tabs -->

#### Linux

```console
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf octoform-1.6.1-linux-x64.tar.gz
./octoform --version
```

#### macOS

```console
shasum -a 256 --check --ignore-missing SHA256SUMS
tar -xzf octoform-1.6.1-macos-arm64.tar.gz
./octoform --version
```

#### Windows

```powershell
$file = 'octoform-1.6.1-windows-x64.zip'
$expected = (Select-String -Path SHA256SUMS -SimpleMatch $file).Line.Split(' ')[0]
(Get-FileHash $file -Algorithm SHA256).Hash -eq $expected
Expand-Archive $file -DestinationPath octoform
.\octoform\octoform.exe --version
```

<!-- /tabs -->

On Linux and macOS the check prints `OK` for the archive; on Windows it prints
`True`. Do not use an archive that does not pass it. Then put `octoform` in a
folder of your `PATH`.

The Windows and macOS executables have no paid signature, so the system may show a
warning. They ignore `NODE_OPTIONS`; `NODE_EXTRA_CA_CERTS` works as with the npm
package.

To update, download and check the new archive, and replace the file.

#### Container image

*Available since 1.5.0.* The image is for `linux/amd64` and `linux/arm64`. It is
published as `ghcr.io/hector-ae21/octoform`, and as `hectorarrechea/octoform` on
Docker Hub. Run it in the folder of your configuration:

```console
docker run --rm -v "$PWD:/work" -e GITHUB_TOKEN ghcr.io/hector-ae21/octoform:1.6.1 plan
```

The image runs as user 1000. To let `init`, `plan --out` or `edit` write a file in
your folder on Linux, add `--user`:

```console
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -e GITHUB_TOKEN ghcr.io/hector-ae21/octoform:1.6.1 plan --out plan.json
```

Pass each `OCTOFORM_SECRET_` variable that a policy names with its own `-e`.

The image has no `git`, so [`config migrate`](../commands/config.md#config-migrate)
cannot check the files for uncommitted changes there, and `--write` refuses.

To run it from a workflow, see
[the container image in a step](../automation/index.md#run-the-container-image-in-a-step).

To update, change the tag to the newer version.

<!-- /tabs -->

## Linux executables

The Linux executables, also the one that Homebrew installs, need glibc 2.28 or
newer and `libstdc++` (GCC 5.1 or newer), as Debian 10, Ubuntu 20.04 and later
have. On Alpine, use the container image. The executables of 1.5.0 also needed
`libatomic`, which many systems do not have: update to 1.5.1.

## Verify what will run

The help output must list `audit`, `plan`, `apply`, `classify`,
`properties sync`, `config`, `inspect` and `members`. It does not print the
version: `octoform --version` does. If a shell
resolves a different installation, inspect the executable path or use the fully
pinned `npx` form.

> [!NOTE]
> **Documentation and package versions**
>
> The selector says `1.x` for every version from `1.0.0`. What arrived later
> says so with **Available since**. The examples use the exact version that
> this documentation was checked with.

## Next step

[Choose and expose a GitHub credential](authentication.md).
