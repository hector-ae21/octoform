---
title: Varios propietarios
description: Gobierna una organización y una cuenta personal desde un solo documento de Octoform revisado, sin repetir la política compartida.
---

Un documento, dos cuentas y la política compartida escrita una sola vez. Es la
forma que introdujo la línea 0.4 y la razón de ser del resto de esa versión.

```yaml title="octoform.yml" file="_examples/multi-owner/octoform.yml"
# Two accounts governed by one reviewed document — the shape 0.4 introduced.
#
# What is worth noticing here is what is *not* repeated. The root `defaults`
# and the named policy under `policies` are written once, and each account
# takes what applies to it. An account is not a copy of the document; it is a
# selection within it.
#
# `example-org` and `example-personal` are placeholders — replace them, then:
#   export GITHUB_TOKEN=...
#   octoform plan --config octoform.yml --owner example-org
#   octoform plan --config octoform.yml            # both, one at a time
#
# Accounts run in declaration order and their reports never interleave. By
# default a failure in one does not stop the other; add --fail-fast to stop at
# the first.

version: 1

defaults:
  merge:
    delete_branch_on_merge: true
    allow_merge_commit: true
    allow_rebase: false

policies:
  published-library:
    features:
      issues: true
    security:
      secret_scanning: true
      secret_scanning_push_protection: true

owners:
  # An organization: rulesets are available at owner level, and custom
  # properties exist, so classification can be persisted.
  example-org:
    classify:
      rules:
        - when: { file_exists: package.json }
          type: npm-package
    types:
      npm-package:
        policies: [published-library]
        default_branch:
          name: main

  # A personal account: the same named policy applies, but nothing here
  # depends on an organization-only feature. `octoform inspect capabilities`
  # reports any declaration that would not apply, with the reason.
  example-personal:
    repos:
      example-tool:
        policies: [published-library]
```

<a id="what-is-shared-and-what-is-not"></a>
## Qué se comparte y qué no

`defaults` y `policies` están en la raíz, así que las dos cuentas los ven. El
bloque propio de cada cuenta declara solo lo que es cierto para ella: la
organización clasifica repositorios y aplica la política con nombre a un tipo, y la
cuenta personal aplica esa misma política a un repositorio por su nombre.

El bloque de una cuenta no es una copia del documento. Es una selección dentro de
él, y leerlo de arriba abajo sigue contando toda la historia de esa cuenta: una
política referenciada nunca sobrescribe una clave que declare la propia capa que
la referencia.

<a id="running-it"></a>
## Cómo ejecutarlo

```console
octoform plan --config octoform.yml --owner example-org
octoform plan --config octoform.yml
```

Sin `--owner` se ejecutan las dos cuentas, de una en una y en el orden de
declaración. Sus informes nunca se entremezclan. Un fallo en una no detiene la
otra a menos que pases `--fail-fast`, y la clase de salida de la ejecución es la
[más grave](../commands/execution-contract.md#when-accounts-end-differently) que
haya producido alguna cuenta.

Un nombre en `--repo` que existe en ambas cuentas se rechaza en lugar de
adivinarse, y el error enumera las formas cualificadas que lo resolverían:

```console
octoform plan --config octoform.yml --repo example-org/example-service
```

<a id="before-the-first-run-against-a-new-account"></a>
## Antes de la primera ejecución contra una cuenta nueva

```console
octoform inspect capabilities --config octoform.yml
```

Informa del tipo de cada cuenta, su identidad numérica, si están disponibles los
conjuntos de reglas (rulesets) de ámbito de organización y si se declara
`classify.property` para una cuenta que no puede tenerlo. La cuenta personal de
aquí no declara nada exclusivo de organizaciones, pero la comprobación es lo que lo
demuestra en lugar de darlo por hecho.

<a id="migrating-an-existing-single-owner-file"></a>
## Migrar un fichero existente de un solo propietario

Un fichero que nombra su cuenta en un campo `owner` de raíz conserva exactamente su
significado y produce los mismos planes. No hay que cambiar nada. Cuando quieras
esta forma:

```console
octoform config migrate --config octoform.yml
octoform config migrate --config octoform.yml --write
```

Muestra una vista previa por defecto, conserva los comentarios y el orden, y
rechaza `--write` cuando el fichero tiene cambios sin confirmar, de modo que la
conversión siempre se puede revisar como un diff. Consulta
[`octoform config`](../commands/config.md).
