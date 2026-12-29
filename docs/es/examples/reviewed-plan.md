---
title: Plan revisado
description: Separa la aprobación de un cambio de Octoform de su ejecución con un plan guardado que se niega a desviarse.
---

La persona que aprueba un cambio y el proceso que lo ejecuta no tienen por qué ser
los mismos. Este ejemplo está escrito para esa separación.

```yaml title="octoform.yml" file="_examples/reviewed-plan/octoform.yml"
# A configuration written to be planned by one party and applied by another.
#
# Nothing in the YAML enables that separation — the separation comes from how
# the two commands are run:
#
#   # reviewer, read-only credentials
#   octoform plan  --config octoform.yml --repo example-service \
#                  --out plan.json --expires-in 30
#
#   # applier, write credentials, after the plan has been reviewed
#   octoform apply --plan plan.json --config octoform.yml
#
# The second command re-checks the artifact schema version, the expiry, the
# authenticated actor, each account's numeric identity, every configuration
# source file, and the resolved configuration itself. If any of them moved it
# refuses and names which one. That is why this example declares settings a
# reviewer would genuinely want to look at before they are applied.
#
# `example-org` is a placeholder — replace it before running anything.

version: 1

owners:
  example-org:
    defaults:
      security:
        secret_scanning: true
        secret_scanning_push_protection: true

    repos:
      example-service:
        merge:
          delete_branch_on_merge: true
        default_branch:
          name: main
        rulesets:
          - name: protected-default
            target_branches: ['~DEFAULT_BRANCH']
            required_approvals: 1
            required_checks: ['build']
            block_force_push: true
```

<a id="the-two-commands"></a>
## Los dos comandos

```console
octoform plan  --config octoform.yml --repo example-service --out plan.json --expires-in 30
octoform apply --plan plan.json --config octoform.yml
```

El primero puede ejecutarse con un token de solo lectura. El segundo necesita
acceso de escritura y realiza exactamente las operaciones que registra el fichero.
Los dos tokens tienen que pertenecer a la misma cuenta, y los dos comandos
necesitan la misma versión de Octoform y la configuración en la misma ruta.

<a id="what-the-second-command-checks-first"></a>
## Qué comprueba primero el segundo comando

Antes de tocar nada vuelve a comprobar ocho cosas y, si alguna ha cambiado, se
niega indicando cuál falló:

| Comprobación | Un fallo significa |
| --- | --- |
| Versión del esquema del artefacto | El fichero procede de una versión incompatible |
| Versión de Octoform | El plan lo guardó otra versión |
| Caducidad | La observación en la que se basa el plan es demasiado antigua para actuar |
| Actor autenticado | Aplica una identidad distinta de la que planificó |
| Identidad numérica de la cuenta | La cuenta se renombró o se sustituyó |
| Resúmenes de los ficheros de configuración | Un fichero que contribuye cambió tras la revisión |
| Resumen de la configuración resuelta | El documento ahora significa otra cosa |
| Estado en GitHub, leído de nuevo | Un cambio guardado ya no es lo que se planificaría |

Un plan obsoleto nunca se repara en silencio ni se vuelve a planificar a escondidas
como otra cosa. El remedio siempre es planificar de nuevo, revisar el plan nuevo y
entregar el artefacto nuevo.

> [!NOTE]
> **Cambiado en 0.5.1**
>
> La `0.5.0` no comprobaba ni la versión de Octoform ni el estado en GitHub, así
> que un ajuste cambiado después de la revisión se sobrescribía.

> [!WARNING]
> **Trata el artefacto como la configuración**
>
> No contiene ninguna credencial, pero sí nombra repositorios privados y sus
> ajustes. No es un adjunto para el log de compilación.

<a id="why-the-settings-here-are-worth-reviewing"></a>
## Por qué merece la pena revisar estos ajustes

Un plan guardado solo sirve si alguien lo lee de verdad. Esta configuración declara
un conjunto de reglas (ruleset) con aprobaciones obligatorias, comprobaciones
obligatorias y bloqueo de force-push en la rama por defecto: el tipo de cambio en
el que un revisor querrá ver los valores actuales y deseados exactos antes de que
alguien lo aplique.

La caducidad es corta a propósito. Treinta minutos bastan para una revisión y son
lo bastante pocos para que un artefacto desatendido deje de poder aplicarse.

<a id="in-automation"></a>
## En automatización

Esta es la forma preferible cuando un workflow aplica cambios. La aprobación que
habría representado la confirmación interactiva de `apply` pasa a ser la revisión
del artefacto del plan, y `--yes` deja de sustituir a una revisión que nunca
ocurrió. Consulta la [guía de automatización](../automation/index.md).
