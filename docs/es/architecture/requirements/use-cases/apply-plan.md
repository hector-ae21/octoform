---
title: UC-08 applyPlan()
description: Especificación del caso de uso de escritura confirmada que vuelve a planificar, pregunta y después intenta exactamente las operaciones mostradas.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-08 |
| Nombre | `applyPlan()` |
| Actor principal | Operador del repositorio |
| Objetivo | Hacer converger una selección que el operador ya ha planificado y entendido |
| Precondición | Una configuración se resuelve; hay disponible un token con permisos suficientes |
| Postcondición de éxito | Cada cambio ejecutable terminó con exactamente un resultado notificado |
| Postcondición de fallo | Declinado, bloqueado o fallido; lo que tuvo éxito no se revierte |
| Comando | `octoform apply` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de applyPlan](../../../../_assets/diagrams/uc-apply-plan.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-apply-plan.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Pide hacer converger una selección que ya ha planificado |
| 2 | Octoform | Vuelve a planificar y muestra el resultado, porque el estado observado hace un momento puede haber cambiado |
| 3 | Octoform | Cuenta los cambios por riesgo, enumera juntos los destructivos y pide confirmación de exactamente las operaciones mostradas, una vez por cuenta |
| 4 | Operador del repositorio | Autoriza esa ejecución, o declina. Un plan que elimina algo se autoriza tecleando el login de la cuenta |
| 5 | Octoform | Intenta cada grupo de endpoints independiente y da a cada cambio un resultado: aplicado, fallido o bloqueado |

<a id="confirmation-is-scoped-to-the-run"></a>
## La confirmación vale solo para la ejecución

La respuesta autoriza las operaciones que se acaban de mostrar, para esa invocación.
No es una aprobación permanente, y no pasa a la siguiente ejecución. Cualquier otra
respuesta declina y termina sin modificar nada.

| El plan | Respuesta aceptada | Sin atención humana |
| --- | --- | --- |
| No elimina nada | `y` | `--yes` |
| Tiene un cambio destructivo | El login de la cuenta, o `y` cuando la ejecución dice `--allow-destructive` | `--yes` junto con `--allow-destructive` |

Solo con `--yes`, una cuenta cuyo plan tiene un cambio destructivo no recibe ningún
cambio, y la ejecución termina con `4`. Consulta los
[cambios destructivos](../../../commands/apply.md#destructive-changes).

`--yes` sustituye a la pregunta, no a la revisión. Solo tiene sitio en un recorrido
en el que la revisión de la configuración, la retención del plan, el alcance de la
credencial y la aprobación del entorno ya hacen el trabajo que hacía la pregunta.

<a id="ordering-and-partial-failure"></a>
## Orden y fallo parcial

Octoform agrupa los ajustes que comparten un endpoint de GitHub, de modo que esos
ajustes tienen éxito o fallan juntos en una sola petición. El cambio de nombre de la
rama por defecto se ejecuta antes que los conjuntos de reglas, las ramas que faltan y
los ficheros semilla, para que usen el nombre de rama declarado. La protección
clásica de una rama que todavía no existe se bloquea en el plan y necesita una
segunda ejecución.

Un cambio cuyo requisito previo registrado falló no se intenta, y se notifica como
bloqueado junto con aquello que esperaba.
[Dónde se detiene el grafo](../../behavior/owner-reconciliation.md#where-the-graph-stops)
enumera los requisitos previos. Los grupos independientes se intentan aunque otro
grupo falle. Por tanto, un fallo no implica que se haya revertido todo: no hay
reversión. La recuperación consiste en volver a planificar, observar el estado
resultante y decidir a partir de ahí.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingApply` | El operador ha pedido converger | Establecer la política y la selección |
| `Presenting` | Se está mostrando un plan recién hecho | Mostrar lo que se va a intentar ahora, no lo que se planificó antes |
| `Confirming` | Se está pidiendo autorización | Pedir más cuando se elimina algo, y tratar cualquier otra respuesta como una negativa |
| `Executing` | Se están intentando las operaciones | Notificar cada resultado por separado, y no afirmar nunca que una operación no intentada tuvo éxito |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `PLAN_PRESENTED` → `applyPlan()` → `CHANGES_APPLIED`
- `PLAN_PRESENTED` → `applyPlan()` → `CONFIGURATION_RESOLVED` cuando se declina

La primera transición ocurre dentro de una sola invocación: `applyPlan()` incluye
`planChanges()`, y por eso se llega antes a `PLAN_PRESENTED`.

| Salida | Significado |
| --- | --- |
| `0` | Se aplicaron todos los cambios, o no había nada que aplicar |
| `1` | Declinado en la pregunta |
| `2` | La configuración o la selección no es válida |
| `3` | No hay token, le falta un scope o GitHub lo ha rechazado |
| `4` | Algo se bloqueó, no se pudo examinar un repositorio o no se autorizó un cambio destructivo |
| `5` | Falló un cambio, o no se pudo planificar una cuenta |

Cuando se dan varias, prevalece la más grave, en el orden `5`, `3`, `2`, `4`, `1`,
`0`.

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** pide, autoriza, declina.
**Octoform** planifica, muestra, pregunta, intenta, informa. Nunca aplica algo que no
haya mostrado, y nunca reintenta en nombre del operador.

<a id="references"></a>
## Referencias

- [`octoform apply`](../../../commands/apply.md)
- [`planChanges()`](plan-changes.md), que este caso de uso incluye
- [Planificar y aplicar con seguridad](../../../guides/plan-and-apply.md)
