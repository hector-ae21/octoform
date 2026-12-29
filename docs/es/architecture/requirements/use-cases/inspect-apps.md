---
title: UC-17 inspectApps()
description: Especificación del caso de uso de solo lectura que enumera las GitHub Apps instaladas en una organización.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-17 |
| Nombre | `inspectApps()` |
| Actor principal | Operador del repositorio |
| Objetivo | Saber qué GitHub Apps pueden actuar en la organización y con qué permisos |
| Precondición | La cuenta seleccionada es una organización; el token puede leer sus instalaciones |
| Postcondición de éxito | Se notifican todas las instalaciones; no se cambia nada |
| Postcondición de fallo | Se notifica el motivo; una lista parcial nunca se presenta como completa |
| Comando | `octoform inspect apps` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de inspectApps](../../../../_assets/diagrams/uc-inspect-apps.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-inspect-apps.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Pregunta qué apps están instaladas |
| 2 | Octoform | Lee todas las instalaciones de cada organización seleccionada |
| 3 | Operador del repositorio | Recibe, por cada app, los repositorios a los que llega, sus permisos, sus eventos y si está suspendida |

<a id="what-it-is-for"></a>
## Para qué sirve

Una app con permisos de escritura puede deshacer lo que fija una política, o hacer lo
que ninguna política permite. Octoform no instala, cambia ni quita apps: la lista está
para revisarla.

<a id="how-it-ends"></a>
## Cómo termina

| Salida | Significado |
| --- | --- |
| `0` | Se imprimió la lista |
| `2` | La cuenta es personal |
| `3` | No hay token, le falta un scope o GitHub lo ha rechazado |
| `5` | GitHub falló |

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingInventory` | El operador ha preguntado | Establecer que la cuenta es una organización |
| `Listing` | Se están leyendo las instalaciones | Leer todas las páginas antes de imprimir nada |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `inspectApps()` → `INSTALLATIONS_REPORTED`
- `CONFIGURATION_RESOLVED` → `inspectApps()` → `CONFIGURATION_RESOLVED` cuando la cuenta
  es personal o no se pueden leer las instalaciones

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** pregunta, recibe.
**Octoform** lee, informa. No cambia nada.

<a id="references"></a>
## Referencias

- [`inspect apps`](../../../commands/inspect.md#inspect-apps)
- [Ejecutar como GitHub App](../../../automation/github-app.md)
