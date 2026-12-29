---
title: UC-11 syncProperties()
description: Especificación del caso de uso de escritura que hace converger el esquema de propiedades personalizadas de una organización con los tipos de repositorio declarados.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-11 |
| Nombre | `syncProperties()` |
| Actor principal | Operador del repositorio |
| Objetivo | Hacer que el esquema de propiedades de la organización y los valores de repositorio declarados explícitamente coincidan con la configuración |
| Precondición | La cuenta seleccionada es una organización; la configuración declara `classify.property` y al menos un tipo; el token puede escribir propiedades de la organización |
| Postcondición de éxito | Los valores permitidos y las asignaciones declaradas han convergido; cada escritura se notifica por separado |
| Postcondición de fallo | Se notifica el motivo; no se presupone nada sobre las escrituras no intentadas |
| Comando | `octoform properties sync` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de syncProperties](../../../../_assets/diagrams/uc-sync-properties.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-sync-properties.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Operador del repositorio | Pide que el esquema de propiedades de la organización coincida con los tipos declarados |
| 2 | Octoform | Lee la definición de la propiedad que tiene ahora la organización, para que los campos que la configuración no declara sobrevivan a la escritura |
| 3 | Octoform | Muestra los valores permitidos y los tipos de repositorio que escribiría, y pide confirmación |
| 4 | Operador del repositorio | Confirma, declina o ya ha confirmado con `--yes` |
| 5 | Octoform | Escribe los valores permitidos, después los tipos declarados para repositorios nombrados que difieran de los registrados, y notifica cada escritura por separado |

<a id="it-asks-before-it-writes"></a>
## Pregunta antes de escribir

El caso de uso muestra lo que escribiría y pregunta. `--yes` sustituye a la pregunta, y
una ejecución desatendida lo necesita. Su alcance es una propiedad: los valores
permitidos salen de las claves de `types`, y los valores registrados, de
`repos.<name>.type`. Una definición que no se pudo leer no se escribe, porque GitHub
sustituye la definición entera y se perderían los campos que nadie leyó.

> [!NOTE]
> **Esto cambió en 0.6.0**
>
> Las versiones anteriores escribían sin preguntar.

<a id="omission-is-not-deletion"></a>
## Omitir no es eliminar

Un repositorio que la configuración no menciona conserva el valor que tenga. El caso de
uso hace converger lo declarado; no trata la configuración como un inventario exhaustivo
de la organización. La excepción es la lista de valores permitidos: se fija exactamente a
los tipos declarados. Es la misma frontera que gobierna todas las demás políticas de
Octoform, y se enuncia aquí porque una operación con forma de esquema es justo donde un
lector tiene más probabilidades de esperar otra cosa.

<a id="permission-is-specific"></a>
## El permiso es específico

Escribir una propiedad personalizada de organización necesita `admin:org` en un token
clásico. Un scope que se informe como ausente falla pronto con un mensaje de corrección
en lugar de a mitad de una ejecución. Las propiedades personalizadas son una
funcionalidad de las organizaciones, así que este caso de uso no se aplica en absoluto a
una cuenta personal.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingSync` | El operador ha pedido la convergencia | Establecer la selección y la clase de cuenta |
| `Reconciling` | Se están comparando los valores declarados con el esquema actual | Considerar solo lo que declara la configuración |
| `Confirming` | Se están mostrando las escrituras | No escribir nada salvo que la respuesta sea `y` o la ejecución diga `--yes` |
| `Writing` | Se está intentando la convergencia | Notificar cada escritura por separado, y dejar en paz los repositorios no declarados |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `CONFIGURATION_RESOLVED` → `syncProperties()` → `PROPERTY_SCHEMA_SYNCHRONIZED`
- `CONFIGURATION_RESOLVED` → `syncProperties()` → `CONFIGURATION_RESOLVED` cuando la
  cuenta no puede admitirlo, se declina la confirmación o falla una escritura

| Salida | Significado |
| --- | --- |
| `0` | La definición y los valores declarados han convergido |
| `1` | Declinado en la pregunta |
| `2` | Una cuenta personal, sin `classify.property` o sin `types` |
| `3` | No hay token, le falta un scope o GitHub lo ha rechazado |
| `4` | No se pudieron leer las definiciones o los valores registrados |
| `5` | Falló una escritura, o no se pudo leer la cuenta |

<a id="vocabulary"></a>
## Vocabulario

El **operador del repositorio** pide, recibe.
**Octoform** compara, hace converger, informa. No elimina un valor sobre el que no se le
haya preguntado.

<a id="references"></a>
## Referencias

- [`octoform properties sync`](../../../commands/properties-sync.md)
- [Clasificación y auditoría](../../../configuration/classification-and-audit.md)
- [Credenciales y permisos](../../../security/credentials-and-permissions.md)
