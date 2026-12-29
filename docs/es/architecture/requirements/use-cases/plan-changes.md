---
title: UC-06 planChanges()
description: Especificación del caso de uso de solo lectura que compara la política resuelta con el estado observado en GitHub y clasifica cada candidato en una categoría.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-06 |
| Nombre | `planChanges()` |
| Actor principal | Operador del repositorio |
| Objetivo | Saber qué cambiaría, para una política explícita y una selección deliberadamente acotada |
| Precondición | Una configuración se resuelve; hay un token disponible |
| Postcondición de éxito | Cada candidato se clasifica en exactamente una categoría y se presenta; GitHub no cambia |
| Postcondición de fallo | Falló el descubrimiento o la observación; la ejecución lo notifica y no aplica nada |
| Comando | `octoform plan` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de planChanges](../../../../_assets/diagrams/uc-plan-changes.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-plan-changes.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Pregunta qué cambiaría, para una política explícita y una selección acotada |
| 2 | Octoform | Resuelve la política, descubre la selección y lee la cuenta y cada repositorio seleccionado |
| 3 | Octoform | Clasifica cada candidato en exactamente una categoría, y nombra lo que omitió o no pudo examinar |
| 4 | Octoform | Presenta el plan y no cambia nada |
| 5 | Operador del repositorio | Confirma el alcance, los valores actuales, los valores deseados, las advertencias y el trabajo bloqueado antes de actuar |

<a id="the-categories"></a>
## Las categorías

Cada diferencia entre la política y GitHub cae en exactamente una categoría:

| Categoría | Significado | Qué hace el operador |
| --- | --- | --- |
| Cambio | Los valores observado y deseado difieren, y el cambio se puede enviar | Confirmar el repositorio, el campo, el valor actual y el valor deseado |
| Sin cambios | Ya coinciden | Nada |
| Bloqueado | No se puede demostrar la disponibilidad o el estado actual, o realizarlo no sería seguro | Corregir el acceso, la aplicabilidad o la política, y volver a planificar |

Un cambio puede llevar una **advertencia**: está disponible y tiene una consecuencia
conocida, así que el operador la resuelve o la acepta explícitamente.

Otros dos resultados se refieren a un repositorio entero y no a una diferencia:

| Resultado | Significado |
| --- | --- |
| No examinado | No se pudo leer el repositorio, o el tipo del que depende su política. No se planifica nada para él y la ejecución termina en la clase `4` o peor. |
| Omitido | El repositorio está archivado y la política no lo desarchiva. GitHub rechaza cualquier escritura en él, así que se nombra y no se lee más. |

El trabajo bloqueado permanece en el informe. Nunca se elimina, nunca se cuenta como
convergencia y nunca se entrega al aplicador.

> [!NOTE]
> **Disponible desde 0.4.1**
>
> Los recuentos por cuenta son excluyentes para que sumen el número de repositorios
> examinados, lo que coloca bajo `changed` un repositorio que a la vez tiene cambios y
> está bloqueado. Por eso el número de repositorios con trabajo bloqueado se indica
> junto a los totales, de modo que el resumen no pueda minimizar lo que el plan no
> puede aplicar. Consulta [`octoform plan`](../../../commands/plan.md).

<a id="a-narrowed-run-leaves-the-account-out"></a>
## Una ejecución acotada deja fuera la cuenta

Con `--repo` o `--type`, los cambios de la propia organización quedan fuera y la
ejecución lo dice. No pertenecen a ningún repositorio, así que incluirlos haría que una
ejecución deliberadamente acotada fuera más amplia de lo que parece.

<a id="reading-order-across-accounts"></a>
## Orden de lectura entre cuentas

Cuando una configuración declara varias cuentas, se ejecutan una a una en el orden de
declaración, así que sus informes nunca se entremezclan. Por defecto, un fallo en una no
detiene las demás; `--fail-fast` se detiene tras la primera que falló o fue rechazada, y
nombra las cuentas que no ejecutó. La clase de salida de la ejecución es la más grave que
haya producido cualquier cuenta.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingPlan` | El operador ha preguntado, no se ha leído nada | Establecer la política y la selección antes de gastar una petición |
| `Observing` | Se está leyendo el estado de GitHub | Distinguir un valor que no se ha podido leer de uno que no está |
| `Classifying` | Se están clasificando los candidatos | Poner cada candidato en exactamente una categoría, y no dejar nunca ninguno sin clasificar |
| `Presenting` | Se está mostrando el plan | Mostrar el trabajo bloqueado como parte del plan, no como un aparte |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `planChanges()` → `PLAN_PRESENTED`

La clase de salida distingue lo que se encontró. Cuando se dan varias, prevalece la más
grave:

| Salida | Significado |
| --- | --- |
| `0` | No hay nada que hacer |
| `1` | Se encontraron cambios ejecutables |
| `2` | La configuración o la selección no es válida |
| `3` | No hay token, le falta un scope o GitHub lo ha rechazado para una cuenta |
| `4` | Algo está bloqueado, o no se pudo examinar un repositorio |
| `5` | No se pudo planificar una cuenta por otro motivo |

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** pregunta, confirma, acota.
**Octoform** resuelve, observa, clasifica, presenta. Nunca intenta nada y nunca descarta
en silencio un candidato que no haya podido clasificar.

<a id="references"></a>
## Referencias

- [`octoform plan`](../../../commands/plan.md)
- [`savePlan()`](save-plan.md) para el artefacto revisable
- [`applyPlan()`](apply-plan.md), que incluye este caso de uso
