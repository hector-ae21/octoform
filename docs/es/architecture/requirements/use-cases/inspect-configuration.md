---
title: UC-03 inspectConfiguration()
description: Especificación del caso de uso sin conexión que muestra la configuración de Octoform completamente resuelta para una selección.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-03 |
| Nombre | `inspectConfiguration()` |
| Actor principal | Operador del repositorio |
| Objetivo | Ver qué gobernará realmente una selección, sin deducirlo de un plan |
| Precondición | Existe un fichero de configuración y se resuelve |
| Postcondición de éxito | Se ha presentado la forma resuelta final; nada en ella puede tener la forma de una credencial |
| Postcondición de fallo | No se presenta nada; se notifica un error de configuración o de selector, y la ejecución termina con `2` |
| Comando | `octoform inspect config` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de inspectConfiguration](../../../../_assets/diagrams/uc-inspect-configuration.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-inspect-configuration.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Pregunta qué gobernará realmente un repositorio |
| 2 | Octoform | Resuelve la selección sin conexión, con la misma garantía que da `validateConfiguration()`: sin token y sin red |
| 3 | Octoform | Imprime la forma resuelta final, opcionalmente envuelta en el sobre JSON versionado |
| 4 | Operador del repositorio | Compara la forma resuelta con lo que esperaba que se gestionara |

<a id="two-questions"></a>
## Dos preguntas

"¿Qué se aplicará?" se responde para una cuenta entera. "¿Por qué ha ganado esto?" se
responde para un repositorio, desde `1.1.0`: con `--repo`, cada valor nombra la capa y
el fichero que lo decidieron.

Sigue funcionando sin conexión, así que no conoce un tipo que solo está almacenado en
GitHub. El operador puede darlo. Consulta
[de dónde viene cada valor](../../../commands/inspect.md#where-each-value-comes-from).

<a id="why-nothing-is-redacted"></a>
## Por qué no se oculta nada

Una configuración que contiene un valor o una clave con la forma de una credencial
emitida no carga, ni en este caso de uso ni en ningún otro. La negativa se produce antes
de que haya un resultado que imprimir, y nombra la ubicación sin repetir el valor. Por
tanto, la salida está completa, no filtrada. Sigue nombrando repositorios privados, así
que trátala como a la propia configuración.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingResolved` | El operador ha pedido la vista resuelta | Aceptar una selección sin contactar con nada |
| `Resolving` | Se están incorporando las capas | Producir exactamente la forma que usaría un comando que habla con GitHub |
| `Presenting` | Se está mostrando el resultado | Imprimir la forma que usan los demás comandos, sin interpretarla |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `inspectConfiguration()` → `CONFIGURATION_RESOLVED`

La autotransición es exacta: el operador averigua algo pero no tiene nada nuevo. No se
leyó ningún estado de GitHub, así que no se ha establecido ninguna capacidad,
repositorio ni identidad.

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** pregunta, compara.
**Octoform** resuelve, presenta. Informa de una forma, nunca de una recomendación sobre
esa forma.

<a id="references"></a>
## Referencias

- [`octoform inspect`](../../../commands/inspect.md)
- [Selección y precedencia](../../../configuration/selection-and-precedence.md)
- [Credenciales y permisos](../../../security/credentials-and-permissions.md)
