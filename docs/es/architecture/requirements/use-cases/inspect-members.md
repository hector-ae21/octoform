---
title: UC-12 inspectMembers()
description: Especificación del caso de uso de solo lectura que informa de quién está en una organización y cuáles de las personas que nombra la configuración no lo están.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-12 |
| Nombre | `inspectMembers()` |
| Actor principal | Operador del repositorio |
| Objetivo | Saber quién está en la organización, y cuáles de las personas que nombra la configuración no lo están |
| Precondición | La cuenta seleccionada es una organización; el token puede leer su pertenencia |
| Postcondición de éxito | Se notifican los cuatro listados y la comparación; no se cambia nada |
| Postcondición de fallo | Se notifica el motivo; ningún listado se presenta como completo cuando no lo estaba |
| Comando | `octoform inspect members` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de inspectMembers](../../../../_assets/diagrams/uc-inspect-members.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-inspect-members.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Pregunta quién está en la organización, y cuáles de las personas que nombra la configuración no lo están |
| 2 | Octoform | Lee los propietarios, los miembros, los colaboradores externos y las invitaciones que están pendientes o que han fallado |
| 3 | Octoform | Recoge todos los logins que nombra la configuración, con las rutas que los nombran, y resta a todos los que la organización ya conoce |
| 4 | Operador del repositorio | Recibe los listados, la respuesta sobre la autenticación en dos factores o el motivo por el que no es visible, y las personas que no están en ninguna parte de la organización |

<a id="the-listings-are-not-the-point"></a>
## Los listados no son lo importante

Cada listado de aquí es algo que GitHub muestra a cualquiera que tenga acceso. Lo que
añade un fichero de configuración es la pregunta que ninguna de las dos partes puede
responder por sí sola: **de las personas a las que este fichero concede cosas, ¿cuáles
no están en la organización en absoluto?**

Esas son las concesiones que se convertirán en invitaciones. Una invitación que nadie
acepta es un acceso que nunca llega, mientras el fichero sigue diciendo que sí.

<a id="what-counts-as-known"></a>
## Qué cuenta como conocido

Un colaborador externo cuenta. Tener acceso a un repositorio sin ser miembro es un
acuerdo legítimo, no una omisión.

Alguien ya invitado cuenta. Se le ha pedido, y volver a pedirlo no es el hallazgo.

<a id="an-absence-that-is-not-an-answer"></a>
## Una ausencia que no es una respuesta

GitHub responde al filtro de autenticación en dos factores solo a un propietario de la
organización. Cuando el token no lo es, el informe lo dice en lugar de no listar a
nadie: una lista vacía se leería como "todo el mundo la tiene activada", que es una
afirmación distinta y puede ser falsa.

Es la misma disciplina que separa lo ilegible de `null` en el resto del producto,
aplicada a un listado en lugar de a un campo.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingInventory` | El operador ha preguntado | Establecer la selección y que la cuenta es una organización |
| `Listing` | Se están leyendo las personas de la organización | Notificar cada listado tal como se lee, y no presentar nunca uno parcial como completo |
| `Comparing` | Se están contrastando con ellas los nombres de la configuración | Decir de dónde salió cada nombre, no solo que apareció |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `inspectMembers()` → `MEMBERSHIP_REPORTED`
- `CONFIGURATION_RESOLVED` → `inspectMembers()` → `CONFIGURATION_RESOLVED` cuando la
  cuenta es personal, salida `2`, o no se puede leer un listado, salida `3` o `5`

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** pregunta, recibe.
**Octoform** lee, compara, informa. No invita a nadie, y no cambia nada.

<a id="references"></a>
## Referencias

- [`octoform members`](../../../commands/members.md)
- [Equipos y pertenencia](../../../configuration/teams.md)
- [Acceso a repositorios](../../../configuration/access.md)
