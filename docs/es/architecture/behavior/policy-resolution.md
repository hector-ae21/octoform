---
title: Resolución de políticas
description: Resuelve los valores por defecto, la política de tipo, las sobrescrituras de repositorio, los valores de tres estados y los límites de la gestión en Octoform.
nav: Resolución de la política
---

La resolución produce un `PolicySet` efectivo para un repositorio seleccionado.
Actúa campo a campo, después de la composición de documentos y del descubrimiento
de tipos.

![Diagrama de actividad UML: valores por defecto, tipo resuelto, repositorio con nombre, cancelación con null, sustitución de colecciones y manage false](../../../_assets/diagrams/policy-resolution.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/policy-resolution.puml)

<a id="precedence"></a>
## Precedencia

```text
defaults -> owners.<login>.defaults -> types.<resolved-type> -> repos.<repository-name>
```

Cada capa incorpora primero las `policies` con nombre que enumera, en el orden de
la lista, y después sus propias claves por encima.

Cómo se combina un valor con el heredado de una capa más amplia depende de lo que
sea:

| Declarado | Efecto sobre el valor heredado |
| --- | --- |
| Un valor único | Lo sustituye |
| `null` | Lo anula, así que el campo no se gestiona |
| Nada | Lo conserva |
| Una lista de recursos, como `rulesets` o `labels` | Sustituye la lista entera |
| `access` o `properties` | Fusiona entrada por entrada; `null` anula una entrada |
| Un bloque vacío | No dice nada y lo conserva |

Un repositorio cuyo tipo viene de una propiedad personalizada que no se pudo leer
no tiene una política conocida. Se informa como no examinado en lugar de
resolverse sin su tipo.

`manage: false` termina la planificación del estado deseado del repositorio, pero
mantiene la visibilidad en el inventario y la auditoría. La exclusión ocurre
antes, en la selección de repositorios, y elimina el repositorio por completo.

Consulta [selección y precedencia](../../configuration/selection-and-precedence.md)
para ver el contrato completo de configuración de cara al usuario.
