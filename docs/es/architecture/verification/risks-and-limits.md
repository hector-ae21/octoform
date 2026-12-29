---
title: Riesgos y límites
description: Riesgos y límites conocidos de Octoform 1.x, qué mitiga cada uno y la evidencia correspondiente.
---

Estas son las situaciones en las que Octoform 1.x puede sorprender a un operador
cuidadoso, o en las que hace menos de lo esperado. Cada una indica qué hace el
producto al respecto y qué queda a cargo del operador.

<a id="risks-when-writing"></a>
## Riesgos al escribir

| ID | Riesgo | Qué lo mitiga | Qué queda a cargo del operador | Evidencia |
| --- | --- | --- | --- | --- |
| RSK-01 | Una ejecución termina a medias porque falla una petición o caduca el token. GitHub no tiene transacciones entre peticiones. | Cada cambio tiene su propio resultado; lo que dependía de un fallo no se intenta. Un token rechazado detiene la ejecución. | Leer los resultados y volver a planificar. No se revierte nada. | [`execute.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/execute.test.ts), [`recovery.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/recovery.test.ts), [`README.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/README.md) |
| RSK-02 | Alguien cambia GitHub entre la lectura y la escritura | `apply` planifica en la misma ejecución; `apply --plan` vuelve a leer antes de la primera escritura | Queda un breve intervalo, que crece con el tiempo que se pase en la pregunta de `apply` | [`src/commands/apply-plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/apply-plan.ts) |
| RSK-03 | Se altera un plan guardado. No está firmado. | Sus comprobaciones detectan un cambio en la configuración, el actor, la cuenta, la versión o el estado de GitHub | Proteger el fichero. Quien puede reescribirlo puede reescribir también sus resúmenes. Pasa `--config`, para que no pueda elegir otra configuración. | [`src/config/plan-artifact.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/config/plan-artifact.ts) |
| RSK-04 | El contenido de un fichero semilla cambia después de revisar el plan | Un plan muestra su tamaño y su resumen. `apply` no escribe un fichero distinto del que planificó, y un plan guardado se rechaza | Revisar los ficheros semilla en el mismo cambio que la configuración | [`src/resources/files/adapter.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/files/adapter.ts), [`planning-safety.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/planning-safety.test.ts) |
| RSK-05 | `classify --apply`, `properties sync`, `members` y `ops` escriben fuera de un plan | Cada uno muestra lo que escribiría y pregunta. Eliminar un miembro o un runner requiere además el login de la cuenta o `--allow-destructive`. | Leer la pregunta. En una automatización, `--yes` la responde por ti. | [`src/commands/classify.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/classify.ts), [`src/commands/properties.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/properties.ts), [`src/operations/operation.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/operations/operation.ts) |
| RSK-06 | Un equipo existente pasa a depender de un padre que crea la misma ejecución y se envía primero | GitHub lo rechaza y se informa como fallido | Volver a planificar: la segunda vez el padre ya existe | [`src/resources/teams/plan.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/teams/plan.ts) |
| RSK-07 | Los repositorios que comparten un valor de propiedad comparten una petición y un resultado | Hasta 30 repositorios por petición; el fallo se informa para cada uno | Volver a planificar para ver qué queda | [`apply.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/apply.test.ts) |
| RSK-08 | Una pertenencia a un equipo o una concesión sobre un repositorio hace que GitHub invite a una persona | Una invitación pendiente cuenta como ya pedida, así que no se repite | Revisar en `inspect members` las personas que nombra la configuración y no están en la organización | [`team-members.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/team-members.test.ts), [`members.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/members.test.ts) |
| RSK-11 | Un autolink o una clave de despliegue se sustituye quitándolo y creándolo de nuevo, porque GitHub no puede actualizarlo | El anterior se vuelve a poner cuando el nuevo se rechaza | Durante un momento no existe. Sustituye una clave en uso cuando no se esté desplegando nada. | [`links-keys.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/links-keys.test.ts) |
| RSK-13 | Ejecutar un workflow, o volver a enviar una entrega de un webhook, inicia trabajo fuera de los ajustes de GitHub: un despliegue, un mensaje, un cargo | La pregunta nombra el workflow, su ref y sus entradas, o el evento y la dirección | Saber qué hace antes de confirmar. No se puede deshacer. | [`operations.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/operations.test.ts) |
| RSK-14 | Un límite de interacción en una organización alcanza a todos los repositorios públicos, también a los que excluye la configuración | La pregunta lo dice, y el límite termina por sí solo | Preferir el límite de un solo repositorio | [`src/operations/interactions.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/operations/interactions.ts) |
| RSK-15 | `edit` cambia el fichero de configuración, y un fichero importado puede servir también a otras cuentas | Muestra las líneas, dice cuándo el fichero es una importación y rechaza un fichero fuera de la carpeta | Confirmar el cambio en Git y validar todas las configuraciones que importan el fichero | [`src/commands/edit.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/edit.ts) |

<a id="risks-around-data-and-credentials"></a>
## Riesgos en torno a los datos y las credenciales

| ID | Riesgo | Qué lo mitiga | Qué queda a cargo del operador | Evidencia |
| --- | --- | --- | --- | --- |
| RSK-09 | La salida y los planes guardados nombran repositorios privados, personas y ajustes | Nunca incluyen ninguna credencial | Restringir quién puede leer los registros y los ficheros, y durante cuánto tiempo | [`credential-safety.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/credential-safety.test.ts) |
| RSK-10 | Un token puede hacer más de lo que necesita la política | Los ámbitos clásicos que faltan se nombran antes de la ejecución | Elegir el token más restringido. Los permisos de otros tipos de token no se pueden comprobar de antemano; una lectura rechazada dice cuál era. | [`src/transports/rest.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/transports/rest.ts) |
| RSK-12 | Quien edita la configuración elige adónde va un secreto | Solo se pueden enviar las variables que empiezan por `OCTOFORM_SECRET_`, y el plan muestra cada destino | Revisar el cambio de un secreto como un cambio de acceso, y dar al job solo los valores que necesita | [`authoring-attempts.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/authoring-attempts.test.ts) |

<a id="limits"></a>
## Límites

| ID | Límite | Efecto | Evidencia |
| --- | --- | --- | --- |
| LIM-01 | El token de una GitHub App no puede eliminar ni convertir a un propietario de la organización, y ninguna protección resguarda de ello a una persona | Revisa los cambios que sacan a personas de un equipo o de un rol. Las protecciones solo cubren la cuenta que ejecuta Octoform, y aquí es un bot. | [`app-identity.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/app-identity.test.ts) |
| LIM-02 | GitHub no dice qué ajustes de Actions fija una empresa o una organización | Un ajuste que no se puede cambiar solo se conoce cuando GitHub lo rechaza, y entonces se informa como bloqueado | [`actions.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/actions.test.ts), [`organization-actions.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/organization-actions.test.ts) |
| LIM-03 | Un equipo secreto que el token no puede ver parece no existir | Un plan puede proponer crear un equipo que ya existe | [`src/github/client.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/github/client.ts) |
| LIM-04 | Las cuentas personales no tienen equipos, roles, conjuntos de reglas de organización ni propiedades personalizadas | Las declaraciones se informan como no aplicables o bloqueadas | [`applicability.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/applicability.test.ts), [`end-to-end.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/end-to-end.test.ts) |
| LIM-05 | `inspect config` no dice de qué capa viene un valor | Sigue la [precedencia](../behavior/policy-resolution.md) a mano | [`src/commands/inspect.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/commands/inspect.ts) |
| LIM-06 | El comando `apply --plan` no se exporta a quien usa la biblioteca | Una aplicación tiene que volver a leer GitHub por su cuenta antes de escribir un plan guardado | [`src/index.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/index.ts) |
| LIM-08 | Una escritura no se repite tras un fallo de red o de servidor | Puede haber surtido efecto, así que termina como un cambio fallido. Vuelve a planificar para verlo. | [`resilience.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/resilience.test.ts) |
| LIM-09 | Los conjuntos de reglas de organización, los grupos de runners, los roles autoritativos, los webhooks de organización y la creación de claves de despliegue solo se probaron contra un GitHub simulado | Pruébalos antes en una organización de pruebas | [Matriz de trazabilidad](traceability-matrix.md#behavior-seen-on-the-real-github) |
| LIM-10 | Una sola persona mantiene el proyecto | El tiempo de respuesta no está garantizado | [`.github/SECURITY.md`](https://github.com/hector-ae21/octoform/blob/v1.0.0/.github/SECURITY.md) |
| LIM-11 | Un repositorio renombrado en una ejecución no se encuentra con su nombre nuevo en los cambios de organización de la misma ejecución | Los conjuntos de reglas, grupos de runners y variables que lo nombran se bloquean. Vuelve a planificar después del cambio de nombre. | [`organization-actions.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/organization-actions.test.ts) |
| LIM-12 | Las variables se imprimen en los planes y se guardan en los planes guardados | Nunca guardes una credencial en una variable | [`actions.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/actions.test.ts) |
| LIM-13 | Borrar un equipo borra sus equipos hijos en GitHub | El plan avisa con los nombres de los que la configuración no declara | [`teams.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/teams.test.ts) |
| LIM-14 | Las protecciones de la cuenta de la ejecución no cubren todas las maneras en que puede perder acceso | Consulta [la cuenta que usa la ejecución](../behavior/owner-reconciliation.md#the-account-the-run-uses) | [`src/resources/account.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/src/resources/account.ts), [`planning-safety.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/planning-safety.test.ts) |
| LIM-15 | Un equipo puede tener acceso a través de un rol de la organización, de la empresa o de su equipo padre | [Lo que no concedió el repositorio](../../configuration/access.md#access-that-does-not-come-from-the-repository) no se puede quitar ahí, y el cambio se bloquea | [`planning-safety.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/planning-safety.test.ts) |
| LIM-16 | GitHub nunca devuelve el valor de un secreto | No se detecta un valor sustituido a mano. Usa [`updated_since`](../../configuration/secrets.md#rotate-a-secret) para volver a enviar el tuyo. | [`secrets.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/secrets.test.ts) |
| LIM-17 | GitHub guarda una sola fecha para todo un webhook | Cualquier edición posterior a `updated_since` cuenta como una rotación de su secreto | [`webhooks.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/webhooks.test.ts) |
| LIM-18 | Los registros privados, los patrones personalizados de detección de secretos y quién tiene Copilot o Codespaces no se gestionan | Se quedan como estén en GitHub, y ningún comando los informa | [Superficie de la API](../../reference/github-api-surface.md) |
| LIM-19 | Los secretos de Codespaces, los ajustes de revisión de código de Copilot y el límite de pull requests de una organización, y la eliminación de runners, solo se probaron contra un GitHub simulado | Pruébalos antes en una organización de pruebas | [Matriz de trazabilidad](traceability-matrix.md#behavior-seen-on-the-real-github) |
| LIM-20 | GitHub solo admite un token clásico para los ajustes de Copilot de una organización | Con otro token, el cambio se informa como bloqueado | [Revisión de código de Copilot](../../configuration/copilot.md) |
| LIM-21 | Una ejecución usa hasta 11 peticiones por repositorio, y GitHub da a un token de usuario 5.000 por hora | Cuando se agota el límite, la ejecución se detiene: `plan` nombra lo que no pudo leer y `apply` no escribe nada más. Divide una cuenta grande con `--type`. | [`scale.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/scale.test.ts) |

<a id="a-contract-that-moves"></a>
## Un contrato que se mueve

GitHub puede cambiar su API en cualquier momento. Un workflow semanal compara los
contratos REST y GraphQL revisados con los publicados y abre una issue cuando
difieren. Solo informa; una persona decide qué cambiar. Consulta
[`.github/workflows/api-contract-drift.yml`](https://github.com/hector-ae21/octoform/blob/v1.0.0/.github/workflows/api-contract-drift.yml) y
[`github-api-drift.test.ts`](https://github.com/hector-ae21/octoform/blob/v1.0.0/test/github-api-drift.test.ts).

Informa de una vulnerabilidad en privado, como explica el
[resumen de seguridad](../../security/index.md).
