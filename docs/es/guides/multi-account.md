---
title: Operar con varias cuentas
description: Introduce una segunda cuenta en un documento de Octoform, acota una ejecución y lee un informe que abarca más de un propietario.
nav: Varias cuentas
---

Un documento que gobierna dos cuentas no tiene el doble de riesgo que uno de una
sola, pero un error en una capa compartida tiene el doble de alcance. Esta guía
trata de mantener honesta esa capa compartida.

<a id="add-the-second-account"></a>
## Añade la segunda cuenta

Un fichero de un solo propietario conserva exactamente su significado en esta
versión, así que no hay plazo de migración. Cuando quieras la forma de varias
cuentas, mueve ambas bajo `owners` y deja en la raíz lo que comparten:

```yaml title="octoform.yml"
version: 1

defaults:
  merge:
    delete_branch_on_merge: true

owners:
  example-org: {}
  example-personal: {}
```

[`octoform config migrate`](../commands/config.md) hace la conversión, con vista
previa por defecto y conservando tus comentarios. Consulta el
[ejemplo de varios propietarios](../examples/multi-owner.md) para ver un documento
que realmente usa esa forma.

<a id="prove-the-accounts-before-you-plan-against-them"></a>
## Comprueba las cuentas antes de planificar contra ellas

```console
octoform config validate    --config octoform.yml
octoform inspect capabilities --config octoform.yml
```

El primero funciona sin conexión y no necesita token: detecta un login de
propietario que no es una cuenta de GitHub válida antes de que una ejecución
gaste varias peticiones en descubrirlo con un `404`. El segundo informa del tipo
de cada cuenta, su identidad numérica, la disponibilidad de conjuntos de reglas
(rulesets) y de si se declara `classify.property` para una cuenta personal, que
no puede tenerlo. Pasa `--strict` para convertir ese informe en una ejecución
fallida. Cualquier otra cosa que solo pueda tener una organización aparece en
`plan` como un cambio bloqueado; consulta las
[declaraciones que no se aplican](../commands/inspect.md#declarations-that-do-not-apply).

Un bloque `organization` en la raíz se aplica a todas las cuentas del fichero.
Ponlo bajo la única organización a la que se refiere.

<a id="narrow-before-you-widen"></a>
## Acota antes de ampliar

Introduce primero una capa compartida nueva contra una cuenta y un repositorio:

```console
octoform plan --config octoform.yml --owner example-org --repo example-service
```

Después quita `--repo` y luego `--owner`. El orden importa porque un cambio en
unos `defaults` de raíz o en una política con nombre de raíz llega a todas las
cuentas a la vez, y la cuenta en la que no estabas pensando es la que te va a
sorprender.

<a id="read-a-report-that-spans-accounts"></a>
## Lee un informe que abarca varias cuentas

Las cuentas se ejecutan de una en una, en el orden de declaración, así que sus
informes nunca se entremezclan. De ello se derivan tres comportamientos:

- Por defecto, un fallo en una cuenta no detiene las demás. La ejecución continúa
  e informa del resultado de cada cuenta. `--fail-fast`, en cambio,
  [se detiene tras la primera cuenta que falla](../commands/index.md#stopping-at-the-first-failure)
  y nombra las que no ejecutó.
- La clase de salida de la ejecución es la
  [más grave](../commands/execution-contract.md#when-accounts-end-differently)
  que haya producido alguna cuenta: `5`, `3`, `2`, `4`, `1`, `0`. Un `4` no te
  dice qué cuenta quedó bloqueada; el informe sí.
- Con `--format json`, `data` es una lista con una entrada por cuenta, incluidas
  las que fallaron.

Limita el trabajo dentro de una cuenta con `--concurrency <n>`.

<a id="disambiguate-a-repository-name"></a>
## Desambigua el nombre de un repositorio

Un nombre simple en `--repo` que coincide con repositorios de más de una cuenta
seleccionada se rechaza en lugar de adivinarse, y el error enumera las formas
cualificadas:

```console
octoform plan --config octoform.yml --repo example-org/example-service
```

Un `--owner` que la configuración no declara también se rechaza, en lugar de
resolverse en silencio a todas las cuentas salvo la que querías.

<a id="where-the-shared-layer-bites"></a>
## Dónde muerde la capa compartida

El modo de fallo que merece la pena ensayar: cambia un ajuste predefinido o una
política de raíz, y cada cuenta que lo importa recibe una política efectiva
distinta en el mismo commit. Mantén los ficheros importados en el mismo cambio
revisado que sus raíces y vuelve a generar un plan para **cada** cuenta después
de editar algo compartido, no solo para la cuenta que motivó el cambio.

Cuando quien aplica no es quien revisa, entrega un
[plan guardado](../examples/reviewed-plan.md) en lugar de un comando. Sus
resúmenes de configuración son los que detectan que una capa compartida cambió
entre la revisión y la ejecución.
