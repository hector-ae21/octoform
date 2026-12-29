---
title: Contexto del operador
description: Los estados que tiene un operador de Octoform 1.x y el caso de uso que lo lleva de uno a otro.
---

Este es el modelo en el que se sitúa cada caso de uso. Cada estado es algo que el
operador tiene; cada transición es un caso de uso con su propia
[especificación](use-cases/index.md).

![Diagrama de estados UML de lo que tiene un operador de Octoform, con casos de uso como transiciones y un final para cada grupo de estados](../../../_assets/diagrams/operator-context.svg)

[Abrir el código fuente PlantUML](../../../_assets/diagrams/sources/operator-context.puml)

<a id="states-are-held-not-displayed"></a>
## Los estados se tienen, no se muestran

Octoform no tiene pantallas, así que aquí un estado no es una vista. Es lo que el
operador ha establecido y sobre lo que puede actuar. El operador de este modelo es
quien ejecuta el comando: cualquier actor principal del
[catálogo de actores](actors-and-use-cases.md).

| Estado | Qué tiene el operador |
| --- | --- |
| `NO_CONFIGURATION` | No se ha resuelto nada. Puede existir un fichero, pero no se ha demostrado que cargue. |
| `CONFIGURATION_RESOLVED` | Un documento que se compone, se valida y nombra sus cuentas. No se ha leído ningún estado de GitHub. |
| `CAPABILITIES_ESTABLISHED` | Evidencia de qué es y qué admite cada cuenta seleccionada. |
| `FINDINGS_REPORTED` | Hallazgos de auditoría sobre los metadatos observados, sin ningún estado deseado declarado para ellos. |
| `PLAN_PRESENTED` | Un plan en pantalla, válido para la observación que lo produjo. |
| `PLAN_SAVED` | Un plan en forma de fichero, ligado a la identidad, la configuración y la versión de Octoform con las que se generó. |
| `CHANGES_APPLIED` | Un resultado por cambio: aplicado, fallido o bloqueado. No garantiza que todos los cambios hayan tenido éxito. |
| `TYPES_PROPOSED` | Tipos de repositorio propuestos, registrados en GitHub solo cuando se pidió `--apply`. |
| `PROPERTY_SCHEMA_SYNCHRONIZED` | Un esquema de propiedades de la organización que ha convergido con los tipos declarados. |
| `MEMBERSHIP_REPORTED` | Quién está en la organización, y cuáles de las personas que nombra la configuración no lo están. |
| `MEMBERSHIP_CHANGED` | Una persona invitada, quitada o convertida. Nunca más de una. |
| `INSTALLATIONS_REPORTED` | Qué GitHub Apps están instaladas en la organización. |
| `OPERATION_DONE` | Una acción enviada una vez a un destino. |

<a id="why-most-states-are-terminal"></a>
## Por qué la mayoría de los estados son terminales

Todos los estados llevan al estado final, y ninguno vuelve a
`CONFIGURATION_RESOLVED`. Es la forma honesta de una herramienta de línea de
comandos: el proceso termina, y entre una invocación y otra no se conserva nada salvo
lo que se haya escrito en disco.

Por eso hay dos transiciones que importan más que las demás, porque son las únicas
que hacen avanzar trabajo:

- De `planChanges()` a `applyPlan()` se pasa **dentro de una misma invocación**.
  `apply` vuelve a planificar y muestra el resultado antes de preguntar, porque el
  estado observado un momento antes puede haber cambiado.
- De `savePlan()` a `applySavedPlan()` se pasa **entre invocaciones**, y solo es
  posible porque el plan se ha persistido. La revisión y la ejecución pueden así
  separarse en el tiempo y entre procesos. Ambas tienen que autenticarse como la
  misma cuenta de GitHub, porque el plan registra su actor.

Cualquier otra continuación aparente (planificar y luego aplicar mañana de memoria)
no está modelada porque Octoform no la admite. Un plan que no se guardó no se puede
aplicar más tarde.

<a id="membership_changed-is-deliberately-outside-the-plan"></a>
## `MEMBERSHIP_CHANGED` queda fuera del plan a propósito

Tres transiciones llegan a él, y ninguna pasa por `PLAN_PRESENTED`. Es una decisión
de diseño y no una omisión: una invitación es un acto dirigido a una persona, a la
que se le avisa por correo, así que se confirma de un login en un login, en la
pregunta o con `--yes`, en lugar de reconciliarse a partir de un fichero. Consulta
[`octoform members`](../../commands/members.md).

`runOperation()` llega a `OPERATION_DONE` por un motivo parecido: volver a ejecutar
un workflow es un suceso, y ningún fichero lo describe.

Otras dos transiciones escriben sin plan: `syncProperties()`, y
`classifyRepositories()` con `--apply`. Ambas escriben una propiedad personalizada y
nada más, tras el mismo tipo de confirmación.

`editConfiguration()` llega a `CHANGES_APPLIED` en una sola invocación, y deja
modificado también el fichero de configuración. Planifica antes de preguntar, y solo
aplica lo que causa la edición.

Todo lo que tiene la organización *en sí* (su perfil, sus políticas de miembros, sus
propiedades, conjuntos de reglas, equipos y roles) sí pasa por `PLAN_PRESENTED`,
porque un ajuste que alcanza a todos los repositorios de una cuenta nunca debería ser
lo único de lo que nadie vio un diff.

`initConfiguration()` es el único que necesita GitHub para llegar a
`CONFIGURATION_RESOLVED`. Los demás trabajan sobre un fichero que alguien escribió.

<a id="self-transitions-are-not-idle"></a>
## Las autotransiciones no están de adorno

Tres transiciones vuelven al estado del que salieron, y cada una dice algo.

- `NO_CONFIGURATION` hacia sí mismo con `validateConfiguration()`: el documento no
  cargó. El operador no tiene más que antes, y el comando termina con `2`.
- `NO_CONFIGURATION` hacia sí mismo con `migrateConfiguration()`: no había nada que
  convertir, o se rechazó la escritura. No cambió ningún fichero, y el comando
  termina con `2`.
- `CONFIGURATION_RESOLVED` hacia sí mismo con `inspectConfiguration()`: se imprime la
  forma resuelta y no se establece nada más allá de ella.

El diagrama dibuja el final al que apunta cada caso de uso que habla con GitHub.
Cuando uno se declina, se rechaza o no se puede llevar a cabo, el operador se queda
en `CONFIGURATION_RESOLVED`; ese final se dibuja y se explica en la especificación.

<a id="traceability"></a>
## Trazabilidad

Usa este modelo como índice. Sigue una transición hasta su especificación para ver la
conversación que contiene, y sigue las flechas salientes de una especificación de
vuelta al estado en el que aterrizan aquí.

Una ejecución puede terminar en cualquier estado, y todos los comandos se detienen
ahí: el diagrama dibuja ese final una vez por cada grupo de estados. La clase de
salida dice cómo terminó. Cada especificación enumera las clases de su caso de uso,
porque difieren. Sus significados están congelados para toda la línea `v0` y figuran
en el [contrato de ejecución](../../commands/execution-contract.md).
