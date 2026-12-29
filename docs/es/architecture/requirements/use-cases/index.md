---
title: Especificaciones de casos de uso
description: Los diecinueve casos de uso de Octoform 1.x, cada uno especificado como una conversación con un actor principal, precondiciones y los estados en los que puede terminar.
nav: Catálogo de especificaciones
---

Cada página de abajo especifica un caso de uso como una conversación: el actor pide,
Octoform responde, y el intercambio termina en un estado que aparece en el
[contexto del operador](../operator-context.md).

Las especificaciones evitan deliberadamente la implementación. No nombran módulos ni
el formato de la salida; las
[realizaciones de los casos de uso](../../software/use-case-realizations.md) y la
[matriz de trazabilidad](../../verification/traceability-matrix.md) las conectan con
el código y sus pruebas. Lo que fijan es el intercambio en sí: qué debe aportar el
actor, qué debe responder Octoform, qué no debe hacer y dónde puede terminar la
conversación.

<a id="catalog"></a>
## Catálogo

El identificador de un caso de uso es estable: nunca se reutiliza ni se renumera,
tampoco cuando se retira un caso de uso.

| ID | Caso de uso | Actor principal | Contacta con GitHub | Puede escribir |
| --- | --- | --- | --- | --- |
| UC-01 | [`validateConfiguration()`](validate-configuration.md) | Autor de políticas | No | No |
| UC-02 | [`migrateConfiguration()`](migrate-configuration.md) | Autor de políticas | No | Los ficheros de configuración, con `--write` |
| UC-03 | [`inspectConfiguration()`](inspect-configuration.md) | Operador del repositorio | No | No |
| UC-04 | [`inspectCapabilities()`](inspect-capabilities.md) | Operador del repositorio | Sí | No |
| UC-05 | [`auditRepositories()`](audit-repositories.md) | Operador del repositorio | Sí | No |
| UC-06 | [`planChanges()`](plan-changes.md) | Operador del repositorio | Sí | No |
| UC-07 | [`savePlan()`](save-plan.md) | Revisor de cambios | Sí | Un fichero de plan |
| UC-08 | [`applyPlan()`](apply-plan.md) | Operador del repositorio | Sí | Sí |
| UC-09 | [`applySavedPlan()`](apply-saved-plan.md) | Revisor de cambios | Sí | Sí |
| UC-10 | [`classifyRepositories()`](classify-repositories.md) | Operador del repositorio | Sí | Solo con `--apply` |
| UC-11 | [`syncProperties()`](sync-properties.md) | Operador del repositorio | Sí | Sí |
| UC-12 | [`inspectMembers()`](inspect-members.md) | Operador del repositorio | Sí | No |
| UC-13 | [`inviteMember()`](invite-member.md) | Operador del repositorio | Sí | Sí, una persona |
| UC-14 | [`removeMember()`](remove-member.md) | Operador del repositorio | Sí | Sí, una persona |
| UC-15 | [`convertMember()`](convert-member.md) | Operador del repositorio | Sí | Sí, una persona |
| UC-16 | [`runOperation()`](run-operation.md) | Operador del repositorio | Sí | Sí, un destino |
| UC-17 | [`inspectApps()`](inspect-apps.md) | Operador del repositorio | Sí | No |
| UC-18 | [`editConfiguration()`](edit-configuration.md) | Operador del repositorio | Sí | Sí, y el fichero de configuración |
| UC-19 | [`initConfiguration()`](init-configuration.md) | Autor de políticas | Sí | Un fichero de configuración nuevo |

`plan` y `apply` cubren todos los ajustes declarados. UC-18 cambia uno de ellos, en
el fichero y en GitHub, mediante el mismo plan. Seis casos de uso escriben sin pasar
por un plan. UC-10 y UC-11 registran los tipos de repositorio en una propiedad
personalizada. UC-13, UC-14 y UC-15 cambian quién está en la organización, persona a
persona. UC-16 actúa una vez sobre un destino, como la ejecución de un workflow.
Todos ellos muestran lo que escribirían y preguntan, salvo que `--yes` sustituya a la
pregunta. Es deliberado y se argumenta en cada especificación: una invitación es un
acto dirigido a una persona, no un estado que describa un fichero.

Todo lo que *tiene* la propia organización (su perfil, sus políticas de miembros, sus
ajustes de Actions, propiedades, conjuntos de reglas, equipos y roles) se planifica
como cualquier otro cambio, con [`planChanges()`](plan-changes.md) y
[`applyPlan()`](apply-plan.md).

<a id="how-to-read-a-specification"></a>
## Cómo leer una especificación

Todas las páginas tienen las mismas secciones:

| Sección | Qué encuentras en ella |
| --- | --- |
| Información del caso de uso | Quién lo inicia, el comando, qué tiene que cumplirse antes y qué se cumple después si tiene éxito o si falla |
| Diagrama de la especificación | El intercambio desde la petición hasta el resultado, dibujado como estados |
| Conversación detallada | El mismo intercambio en forma de tabla, turno a turno |
| Estados internos | De qué es responsable Octoform en cada paso |
| Conexión con el contexto del operador | Qué tiene el operador antes y después |
| Vocabulario | Qué hace la persona y qué hace Octoform |
| Referencias | El comando y la configuración que necesita |

La mayoría de las páginas enumeran además las clases de salida en las que pueden
terminar.

En todas las conversaciones, la persona pide y decide; Octoform observa, informa y
pregunta. Nunca decide por el operador, y nunca trata una omisión como una
instrucción.
