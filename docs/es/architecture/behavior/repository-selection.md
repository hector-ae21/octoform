---
title: Selección de repositorios
description: Entiende el descubrimiento según el propietario, las exclusiones, los filtros de la CLI, la resolución de tipos y el alcance de la observación.
---

La selección decide qué repositorios siguen siendo visibles y cuáles pueden pasar
a la observación del estado deseado. Es independiente de la comparación de la
política.

![Diagrama de actividad UML: detección del propietario, descubrimiento, exclusiones, filtros de repositorio y tipo, archivados, manage false y observación](../../../_assets/diagrams/repository-selection.svg)

[Abrir la fuente PlantUML](../../../_assets/diagrams/sources/repository-selection.puml)

<a id="discovery-rules"></a>
## Reglas de descubrimiento

- Un propietario de tipo organización usa el descubrimiento de repositorios de
  organización que la credencial tiene disponible.
- Un propietario personal que coincide con el usuario autenticado puede incluir
  repositorios privados visibles mediante el descubrimiento del usuario
  autenticado.
- Cualquier otro propietario personal expone solo los repositorios que GitHub
  muestra como públicos de ese usuario.

Primero se quitan los nombres excluidos; los nombres se comparan sin distinguir
mayúsculas de minúsculas. Después, `--repo` y `--type` reducen el alcance del
comando. La resolución de tipos usa `repos.<name>.type` antes que la evidencia de
las propiedades personalizadas de la organización.

<a id="what-a-selected-repository-can-turn-into"></a>
## En qué puede convertirse un repositorio seleccionado

| Situación | Resultado |
| --- | --- |
| Archivado, y la política no define `repo.archived: false` | Se nombra como omitido. No se leen sus detalles, porque GitHub rechaza las escrituras en él. |
| Su tipo está en una propiedad que no se pudo leer | Se informa como no examinado; la ejecución termina con clase `4` o peor |
| `manage: false` | Se lee, pero no se planifica nada |
| Cualquier otro caso | Se compara con la política efectiva |

Los repositorios archivados y con `manage: false` siguen visibles para `audit`,
que los enumera pero no informa de ningún hallazgo para uno archivado.

De cada repositorio que examina, Octoform lee el objeto del repositorio y sus
ajustes de seguridad. Los conjuntos de reglas, la protección de ramas, los
entornos, los colaboradores, los equipos, las etiquetas, los milestones, los
valores de propiedades, las ramas y los ficheros se leen solo cuando la política
efectiva los nombra.

Un nombre de `--repo` que no tenga ninguna cuenta seleccionada es un error de
uso, con código de salida `2`. Un `--type` declarado que no coincida con nada no
es un error.
