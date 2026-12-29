---
title: Seguridad y confianza
description: Entiende las fronteras de confianza, el modelo de credenciales, los controles de automatización y los procedimientos de recuperación de Octoform.
nav: Resumen de seguridad
---

Octoform no tiene autoridad propia. Solo puede observar y modificar lo que
permitan la credencial de GitHub que se le proporciona, el rol del propietario, la
selección de repositorios, la disponibilidad de las funciones y los endpoints de la
API.

Usa esta sección para elegir la credencial útil más pequeña, mantener la
planificación y la modificación en fronteras de confianza separadas y recuperarte
con seguridad cuando una operación no se completa.

<!-- cards -->

- **[Fronteras de confianza y datos](trust-and-data.md)**

  <a id="trust-and-data-boundaries"></a>
  Revisa qué entradas lee Octoform, qué estado de GitHub observa y qué información
  operativa puede aparecer en planes y logs.

  [Revisar el modelo de confianza](trust-and-data.md)

- **[Credenciales y permisos](credentials-and-permissions.md)**

  <a id="credentials-and-permissions"></a>
  Elige entre un token de acceso personal y una GitHub App, y concede solo las
  familias de permisos que requiere la política.

  [Elegir una credencial](credentials-and-permissions.md)

- **[Automatización segura](secure-automation.md)**

  <a id="secure-automation"></a>
  Separa la planificación en pull requests de los trabajos de aplicación protegidos,
  limita la concurrencia e impide que la entrada no confiable llegue a credenciales
  de escritura.

  [Diseñar un workflow seguro](secure-automation.md)

- **[Incidentes y recuperación](incidents-and-recovery.md)**

  <a id="incidents-and-recovery"></a>
  Contén una credencial expuesta, evalúa una modificación parcial, genera un plan
  nuevo y comunica las sospechas de vulnerabilidad por un canal privado.

  [Seguir el procedimiento de recuperación](incidents-and-recovery.md)

<!-- /cards -->

<a id="core-guarantees"></a>
## Garantías básicas

| Frontera | Contrato de Octoform `1.x` |
| --- | --- |
| Configuración | Estado deseado y rutas de origen locales; nunca valores de credenciales |
| Entrada del token | `GITHUB_TOKEN` y después `GH_TOKEN`; nunca forma parte de la política ni del plan |
| Entrada de secretos | Solo las variables llamadas `OCTOFORM_SECRET_*` que nombra la política; las lee `apply`, nunca forman parte de la política, del plan ni de la salida, y se cifran antes de enviarse, salvo el secreto de un webhook |
| `audit` | Inventario y hallazgos de solo lectura |
| `plan` | Observación de solo lectura y comparación determinista |
| `apply` | Muestra su plan, confirma y después envía las modificaciones en orden |
| `inspect` | Solo lectura, incluido `inspect members` |
| `members` | Una persona por invocación, declarada y confirmada antes de enviarse |
| Estado ilegible | Se bloquea en lugar de tratarse como ausente o desactivado, sea cual sea el transporte que no pudo leerlo |
| Capacidad no admitida | Se informa a partir de la evidencia del propietario, del repositorio, del token y de la API cuando está disponible |
| Ficheros | Solo se crean los que faltan; no se sobrescriben ni se borran |
| Dirección de las peticiones | Se rechaza un nombre o una ruta que llegaría a otra dirección, desde `1.3.1` |
| Eliminación | Nunca la implica una omisión. Cada recurso que se puede quitar tiene una palabra que hay que escribir. |
| Bloqueo del propio acceso | Rechazado: quitar al único propietario de la organización, quitar la cuenta con la que está autenticada la ejecución, rebajar el acceso `admin` de esa propia cuenta o sacarla de un [equipo](../configuration/teams.md#authoritative-and-its-two-guards) o un [rol](../configuration/roles.md#authoritative-and-its-two-guards) autoritativo. Cuando esa cuenta es desconocida, no se quita a nadie. La `0.5.1` no cubría un rol que solo enumera equipos |
| Lista autoritativa vacía | Rechazada: un equipo o un rol nunca se vacía porque sus listas no nombren a nadie. Se informa como bloqueado desde la `0.5.2` |

<a id="governing-the-account-is-not-the-same-as-governing-its-repositories"></a>
## Gobernar la cuenta no es lo mismo que gobernar sus repositorios

La diferencia merece dejarse clara antes de concederlo.

Un [permiso base](../configuration/organization.md#reach-and-why-eight-of-these-are-sensitive),
un [conjunto de reglas de organización](../configuration/organization-rulesets.md) y
un [rol de organización](../configuration/roles.md) llegan a todos los
repositorios de la organización, incluidos los que ninguna configuración nombra.
Cada uno se notifica como `sensitive`.

Borrar un [equipo](../configuration/teams.md) se lleva sus equipos hijos, y sacar a
alguien de un equipo lo saca de todos los repositorios a los que llegaba ese
equipo. Ambas cosas son `destructive`.

A este nivel nada se elimina porque un fichero haya dejado de mencionarlo. Un
equipo, una definición de propiedad o un miembro se quitan solo cuando la
configuración lo dice, o mediante un comando que nombra a la persona y pregunta.

> [!WARNING]
> **Mantén privados los informes de seguridad**
>
> No abras una issue pública ante una sospecha de vulnerabilidad, de escalada de
> privilegios, de exposición de un token o de divulgación de un repositorio
> privado. Usa el canal de
> [comunicación privada de vulnerabilidades](https://github.com/hector-ae21/octoform/security/advisories/new)
> del proyecto.
