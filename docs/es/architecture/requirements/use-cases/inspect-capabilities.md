---
title: UC-04 inspectCapabilities()
description: Especificación del caso de uso que informa de lo que Octoform ha resuelto sobre cada cuenta, con la evidencia de cada respuesta.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-04 |
| Nombre | `inspectCapabilities()` |
| Actor principal | Operador del repositorio |
| Objetivo | Saber qué es y qué admite cada cuenta seleccionada, con evidencia, antes de planificar contra ella |
| Precondición | Una configuración se resuelve, y hay un token disponible |
| Postcondición de éxito | Se conocen la clase, la identidad, la disponibilidad de conjuntos de reglas y las declaraciones no aplicables de cada cuenta |
| Postcondición de fallo | No se establece nada; un error de configuración termina con `2`, un fallo de autenticación termina con `3` |
| Comando | `octoform inspect capabilities` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de inspectCapabilities](../../../../_assets/diagrams/uc-inspect-capabilities.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-inspect-capabilities.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Pregunta qué cree Octoform que admite cada cuenta seleccionada |
| 2 | Octoform | Pregunta a GitHub, porque es allí donde está la evidencia, y resuelve cada cuenta por su login |
| 3 | Octoform | Informa de la clase de cuenta, su identidad numérica, si hay conjuntos de reglas de organización disponibles y cada declaración que no se aplica a esta clase de cuenta, cada una con su motivo; con `--repo`, también si ese repositorio puede usar conjuntos de reglas |
| 4 | Operador del repositorio | Corrige la declaración, o acepta que se notifique en cada ejecución |

<a id="evidence-not-assumption"></a>
## Evidencia, no suposiciones

Cada línea que produce este caso de uso es una observación:

- la **clase de cuenta** se resuelve desde la API, no se deduce de cómo está escrita la
  configuración;
- la **identidad numérica** es estable frente a los cambios de nombre, y es lo que
  verifica un [plan guardado](save-plan.md);
- la **disponibilidad de conjuntos de reglas de organización** se notifica como
  disponible, no disponible o desconocida, y lo desconocido nunca se trata como
  disponible;
- la **disponibilidad de conjuntos de reglas de un repositorio**, que se pide con
  `--repo`, se notifica con su estado, su motivo y la clase de evidencia que lo
  respalda;
- una **declaración no aplicable** se notifica con el motivo por el que no se aplica, y
  nunca se ignora en silencio.

Una comprobación de capacidad no concede permisos, y no deduce una autorización a partir
del nombre de un plan comercial.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingEvidence` | El operador ha preguntado, no se ha leído nada | Establecer la selección antes de gastar una petición |
| `Resolving` | Se están resolviendo las cuentas por login | Tratar la API como la autoridad sobre qué es cada cuenta |
| `Presenting` | Se está presentando la evidencia | Indicar el motivo de cada respuesta, para que el operador pueda discrepar |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `inspectCapabilities()` → `CAPABILITIES_ESTABLISHED`
- `CONFIGURATION_RESOLVED` → `inspectCapabilities()` → `CONFIGURATION_RESOLVED` cuando
  el token no puede autenticarse

Es el primer caso de uso del contexto que sale de la zona sin conexión y, por tanto, el
primero que puede fallar con la salida `3`. Un repositorio que no existe es un error de
selección y termina con `2`.

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** pregunta, corrige, acepta.
**Octoform** resuelve, observa, informa. Nunca presupone la clase de una cuenta y nunca
convierte un "desconocido" en un sí.

<a id="references"></a>
## Referencias

- [`octoform inspect`](../../../commands/inspect.md)
- [Autenticación y códigos de salida](../../../commands/execution-contract.md)
- [`planChanges()`](plan-changes.md)
