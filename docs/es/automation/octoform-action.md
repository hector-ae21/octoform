---
title: Octoform Action
description: Muestra el plan de una política en la pull request que la cambia, con la GitHub Action oficial.
---

> [!NOTE]
> **Disponible desde 1.3.0**
>
> La Action ejecuta Octoform `1.0.0` o posterior. Su primera versión llegó con `1.3.0`.

[`hector-ae21/octoform-action`](https://github.com/hector-ae21/octoform-action)
ejecuta un comando de solo lectura. Escribe el resultado en el resumen del trabajo
y, en una pull request, en un comentario que mantiene actualizado.

Nunca aplica cambios. Para eso, [aplica un plan aprobado](reviewed-apply.md).

| `command` | Qué ejecuta | Necesita un token |
| --- | --- | --- |
| `plan` | [`octoform plan`](../commands/plan.md). El predeterminado | Sí |
| `audit` | [`octoform audit`](../commands/audit.md) | Sí |
| `validate` | [`octoform config validate`](../commands/config.md#config-validate) | No |

<a id="check-a-policy-in-a-pull-request"></a>
## Comprueba una política en una pull request

```yaml title=".github/workflows/policy.yml"
name: Policy

on:
  pull_request:

permissions:
  contents: read
  pull-requests: write

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: hector-ae21/octoform-action@v1
        with:
          command: validate
```

`pull-requests: write` es solo para el comentario. Sin él, pon `comment: false`.

<a id="show-the-plan"></a>
## Muestra el plan

`plan` lee las cuentas de la política, así que necesita un token que pueda leerlas.
Usa un token de corta duración de [tu GitHub App](github-app.md):

```yaml
      - uses: actions/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e # v3.5.0
        id: app
        with:
          client-id: ${{ vars.OCTOFORM_CLIENT_ID }}
          private-key: ${{ secrets.OCTOFORM_PRIVATE_KEY }}
          owner: ${{ github.repository_owner }}
      - uses: hector-ae21/octoform-action@v1
        with:
          token: ${{ steps.app.outputs.token }}
```

> [!WARNING]
> **Quien pueda cambiar la política puede usar este token**
>
> El trabajo opera con ficheros de la pull request. Da al token solo acceso de
> lectura, omite las pull requests desde forks y no uses `pull_request_target`.
> El comentario muestra nombres y ajustes de repositorios privados a cualquiera
> que pueda leer la pull request.

<a id="decide-when-the-job-fails"></a>
## Decide cuándo falla el trabajo

`fail-on` indica qué resultados hacen fallar el trabajo:

| Resultado | `error` (por defecto) | `blocked` | `changes` |
| --- | --- | --- | --- |
| Nada que hacer | Pasa | Pasa | Pasa |
| Cambios o hallazgos pendientes | Pasa | Pasa | Falla |
| Algo bloqueado, o que no se pudo leer | Pasa | Falla | Falla |
| Configuración incorrecta, token rechazado o un fallo | Falla | Falla | Falla |

<a id="choose-the-versions"></a>
## Elige las versiones

- `@v1` sigue las correcciones de la Action. Fija un commit si necesitas una
  referencia que nunca se mueva.
- Cada versión de la Action tiene una versión predeterminada de Octoform. Pon en
  `version` una exacta para elegirla. La Action `1.2.0` ejecuta Octoform `1.4.0` por defecto, y la `1.1.2`, la `1.3.1`.
  Las versiones `1.1.0` y `1.1.1` ejecutan la `1.3.0`, que no tiene su corrección de seguridad.

Antes de ejecutarse, la Action comprueba la firma del registro y la procedencia
del paquete.

El [README de la Action](https://github.com/hector-ae21/octoform-action#readme)
enumera todas las entradas y salidas.

<a id="the-action-or-your-own-workflow"></a>
## La Action o tu propio workflow

| Quieres | Usa |
| --- | --- |
| Ver el plan en la pull request | La Action |
| Mantener una issue abierta mientras algo difiera | [Informar de la desviación](drift-report.md) |
| Comparar la política resuelta antes y después de un cambio, sin token | [Validar una política](validate-policy.md) |
| Escribir en GitHub | [Aplicar un plan aprobado](reviewed-apply.md) |
