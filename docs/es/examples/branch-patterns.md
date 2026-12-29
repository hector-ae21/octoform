---
title: Patrones de selección de ramas
description: Compara cuatro formas admitidas de apuntar a ramas desde los conjuntos de reglas de un repositorio.
nav: Patrones de ramas
---

Los conjuntos de reglas (rulesets) pueden seguir la rama por defecto actual de un
repositorio, nombrar una rama, coincidir con una familia o enumerar un conjunto
fijo. La forma correcta depende del modelo de versiones del repositorio.

<a id="configuration"></a>
## Configuración

```yaml title="octoform.yml" file="_examples/branch-patterns/octoform.yml"
# octoform has no opinion on how you name or structure branches. This file
# shows four unrelated ways different projects do it — none of them is "the"
# convention, they are just different valid choices, targeted with the same
# `target_branches` field:
#
#   - a single default branch, whatever it is called (~DEFAULT_BRANCH)
#   - one explicit, hand-picked branch name
#   - a family of branches matched by a glob
#   - several explicit branches at once
#
# Pick whichever shape matches how your own project actually branches, or
# none of them — `rulesets` is entirely optional.
#
# `org-name` and the repository names below are placeholders — replace them
# with your own organization and repositories before running this:
#   export GITHUB_TOKEN=...
#   octoform plan --config octoform.yml

owner: org-name

types:
  # Whatever the default branch is named. Survives a rename from master to
  # main, or any other rename, without editing this file.
  default-branch-only:
    rulesets:
      - name: default-branch
        target_branches: ['~DEFAULT_BRANCH']
        block_force_push: true

  # One specific, always-present branch, regardless of which one is default.
  named-branch:
    rulesets:
      - name: trunk
        target_branches: [trunk]
        block_force_push: true

  # A family of branches sharing a prefix. "release/*" is one common shape;
  # your project might use "deploy/*", "env/*", or something else entirely.
  release-branches:
    rulesets:
      - name: release-branches
        target_branches: ['release/*']
        required_approvals: 1
        block_force_push: true
        block_deletion: true

  # More than one explicit branch protected the same way — useful when a
  # project maintains a small, fixed, hand-managed set of long-lived lines
  # rather than an open-ended pattern.
  fixed-set-of-branches:
    rulesets:
      - name: maintained-lines
        target_branches: [main, stable, lts]
        block_force_push: true

# org-name has no type recorded for any repository (no custom property, and
# this file has no `classify.rules`), so without this section none of the
# four types above would ever be assigned and `plan` would report nothing
# for any of them. Assigning one placeholder repository to each type here is
# purely to make the example concrete — an organization with a `classify`
# block, or custom properties already set, would not need this.
repos:
  library-a: { type: default-branch-only }
  library-b: { type: named-branch }
  web-app: { type: release-branches }
  cli-tool: { type: fixed-set-of-branches }
```

<a id="choose-a-targeting-strategy"></a>
## Elige una estrategia de selección

| Estrategia | Úsala cuando |
| --- | --- |
| `~DEFAULT_BRANCH` | La protección deba seguir un futuro cambio de nombre de la rama por defecto. |
| Nombre exacto | Una rama tiene un papel permanente con independencia de la rama por defecto. |
| Glob como `release/*` | Las ramas nuevas de una familia con nombre deban heredar la política. |
| Lista fija | Se mantiene un conjunto pequeño y revisado de líneas de larga duración. |

A cada repositorio de muestra se le asigna un tipo distinto para que el plan haga
visibles las cuatro estrategias. Sustituye esos nombres y asignaciones de tipo por
el modelo de clasificación que use el propietario de destino.

> [!WARNING]
> **Revisa las restricciones destructivas**
>
> Bloquear el borrado o el force-push cambia cómo recuperan y retiran ramas los
> mantenedores. Confirma el ciclo de vida previsto de las ramas antes de aplicar
> un conjunto de reglas.
