---
title: UC-01 validateConfiguration()
description: Especificación del caso de uso sin conexión que demuestra que una configuración de Octoform carga antes de gastar en ella ninguna credencial.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-01 |
| Nombre | `validateConfiguration()` |
| Actor principal | Autor de políticas |
| Objetivo | Establecer que un documento de configuración se compone y se valida, y saber qué cuentas declara |
| Precondición | Existe un fichero de configuración y se puede leer |
| Postcondición de éxito | Se ha demostrado que el documento se resuelve; se conocen sus cuentas |
| Postcondición de fallo | No se establece nada; se notifica el primer error con su fichero y su ruta YAML |
| Comando | `octoform config validate` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de validateConfiguration](../../../../_assets/diagrams/uc-validate-configuration.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-validate-configuration.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Autor de políticas | Pregunta si un fichero de configuración es válido |
| 2 | Octoform | Carga el documento exactamente como lo haría un comando que habla con GitHub: sigue las importaciones relativas al fichero que las declara, incorpora las políticas con nombre y aplica la precedencia entre capas |
| 3 | Octoform | Comprueba todas las reglas que no necesitan el estado de GitHub |
| 4 | Octoform | Notifica las cuentas resueltas, o el primer error con su fichero y su ruta YAML |
| 5 | Autor de políticas | Corrige el documento, o sigue adelante sabiendo que se resuelve |

<a id="what-turn-3-checks"></a>
## Qué comprueba el turno 3

Cada uno de estos casos se notifica con su ubicación y no como un fallo de análisis
genérico:

- una clave desconocida, nombrada junto a la clave declarada más parecida;
- un valor de una clase incorrecta;
- un ciclo de importaciones o de políticas, con la cadena que lo produjo;
- una referencia a una política que nunca se declaró;
- un valor con la forma de una credencial emitida;
- un propietario declarado que no es un login de cuenta de GitHub;
- dos propietarios, repositorios, equipos o personas cuyos nombres solo difieren en las
  mayúsculas y minúsculas;
- una entrada de repositorio cuyo `type` no está declarado bajo `types`;
- un fichero semilla que no se puede leer, o que está fuera del directorio del fichero
  que lo declara.

La comprobación de los propietarios hace más trabajo del que parece. De cada propietario
declarado se pregunta a la API por su login, así que un login con un separador de ruta,
un carácter de control, un guion al principio o al final, o un homoglifo que solo se
parece a la cuenta que se quería, se detecta aquí, con su motivo, en lugar de aparecer
como un `404` opaco varias peticiones después en una ejecución posterior.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingCheck` | El autor ha preguntado, no se ha leído nada | Aceptar una ruta y nada más |
| `Composing` | Se están incorporando las importaciones y las políticas con nombre | Resolver exactamente como lo haría un comando que habla con GitHub, para que la respuesta sea trasladable |
| `Reporting` | Se está presentando el veredicto | Nombrar el fichero y la ruta YAML de cualquier error, y no repetir nunca un valor con forma de credencial |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

Este caso de uso implementa la transición que sale de `NO_CONFIGURATION`:

- `NO_CONFIGURATION` → `validateConfiguration()` → `CONFIGURATION_RESOLVED`
  cuando el documento carga, con salida `0`;
- `NO_CONFIGURATION` → `validateConfiguration()` → `NO_CONFIGURATION` cuando no
  carga, con salida `2`.

La autotransición es la razón de ser del caso de uso. Un documento que no carga deja al
autor exactamente con lo que tenía antes.

<a id="vocabulary"></a>
## Vocabulario

El **autor de políticas** pregunta, corrige, sigue adelante.
**Octoform** carga, compone, comprueba, informa. Nunca repara un documento y nunca
adivina un valor que se pretendía poner.

<a id="references"></a>
## Referencias

- [`octoform config`](../../../commands/config.md)
- [Composición de documentos](../../../configuration/document-composition.md)
- [Contexto del operador](../operator-context.md)
