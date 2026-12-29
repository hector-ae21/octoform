---
title: UC-18 editConfiguration()
description: Especificación del caso de uso confirmado que cambia un ajuste en el fichero de configuración y después en GitHub.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-18 |
| Nombre | `editConfiguration()` |
| Actor principal | Operador del repositorio |
| Objetivo | Cambiar un ajuste de un repositorio o de la organización, en la configuración y en GitHub |
| Precondición | La configuración carga y declara la cuenta; el token puede cambiar el ajuste |
| Postcondición de éxito | El fichero declara el ajuste, y GitHub coincide con él |
| Postcondición de fallo | No se escribió nada, o el fichero declara el ajuste y el siguiente plan muestra lo que falta |
| Comando | `octoform edit <action>` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama de estados UML de editConfiguration: la edición se prepara, se planifica, se confirma, se escribe en el fichero y se aplica en GitHub](../../../../_assets/diagrams/uc-edit-configuration.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-edit-configuration.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Nombra un ajuste y su valor, o un recurso y qué hacer con él |
| 2 | Octoform | Encuentra el fichero que lo declara y prepara la edición en memoria |
| 3 | Octoform | Rechaza una edición que deje la configuración inválida, que tenga un efecto distinto del pedido o que esté en un fichero fuera de la carpeta de la configuración |
| 4 | Octoform | Planifica la configuración editada y conserva solo los cambios que causa la edición; se niega cuando alguno de ellos está bloqueado |
| 5 | Octoform | Muestra las líneas del fichero y los cambios en GitHub, y cuenta lo que ya estaba pendiente |
| 6 | Operador del repositorio | Confirma, o ya lo ha hecho con `--yes`; un cambio destructivo requiere además `--allow-destructive`, o teclear el login de la cuenta |
| 7 | Octoform | Comprueba que ni los ficheros ni los cambios planificados se han movido mientras esperaba, y escribe el fichero |
| 8 | Octoform | Aplica los cambios y notifica el resultado de cada uno |

<a id="the-file-comes-first"></a>
## El fichero va primero

Tienen que cambiar dos sitios, y el comando puede detenerse entre ambos. Con el fichero
primero, lo que queda es una diferencia que `plan` muestra y `apply` termina. Con GitHub
primero, sería un cambio que el siguiente `apply` deshace.
[ADR-014](../../decisions/adr-014-edit-the-file-first.md) recoge la decisión.

<a id="one-edit-not-one-apply"></a>
## Una edición, no un apply

Octoform compara dos planes: uno con el ajuste y otro sin él. Lo que tienen ambos
estaba pendiente antes, y sigue pendiente. Cuando GitHub se llevaría una diferencia
pendiente en la misma petición que la edición, la edición se rechaza, porque no se
podría hacer sola.

<a id="how-it-ends"></a>
## Cómo termina

| Salida | Significado |
| --- | --- |
| `0` | Escrito y aplicado, o nada que hacer |
| `1` | Declinado en la pregunta |
| `2` | La línea de comandos, el valor o la configuración editada no es válida |
| `3` | No hay token, le falta un scope o GitHub lo ha rechazado |
| `4` | La edición se rechazó, o un cambio está bloqueado |
| `5` | No se pudo escribir el fichero, o GitHub rechazó un cambio |

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `Preparing` | La edición existe solo en memoria | Establecer que significa lo que se pidió, y nada más |
| `Planning` | La configuración editada se compara con GitHub | Separar lo que causa la edición de lo que estaba pendiente |
| `Asking` | Se han mostrado las dos diferencias | Decir qué no se puede deshacer |
| `Writing` | Se está sustituyendo el fichero | Dejar el fichero antiguo o el nuevo, nunca una parte |
| `Applying` | Se están enviando los cambios | Dar a cada cambio un resultado |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `editConfiguration()` → `CHANGES_APPLIED`
- `CONFIGURATION_RESOLVED` → `editConfiguration()` → `CONFIGURATION_RESOLVED` cuando se
  rechaza o se declina, o no hay nada que hacer

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** nombra, confirma.
**Octoform** encuentra, prepara, planifica, muestra, pregunta, escribe, aplica, informa.
Nunca edita lo que comparten varios repositorios, y nunca aplica un cambio que la
edición no haya causado.

<a id="references"></a>
## Referencias

- [`octoform edit`](../../../commands/edit.md)
- [`planChanges()`](plan-changes.md) y [`applyPlan()`](apply-plan.md), que utiliza
- [`migrateConfiguration()`](migrate-configuration.md), el otro caso de uso que escribe la configuración
