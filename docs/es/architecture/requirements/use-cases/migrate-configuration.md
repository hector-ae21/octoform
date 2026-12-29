---
title: UC-02 migrateConfiguration()
description: Especificación del caso de uso sin conexión que convierte un documento de Octoform de un solo propietario a la forma de varios propietarios sin perder comentarios.
---

<a id="use-case-information"></a>
## Información del caso de uso

| Atributo | Valor |
| --- | --- |
| Identificador | UC-02 |
| Nombre | `migrateConfiguration()` |
| Actor principal | Autor de políticas |
| Objetivo | Convertir un documento que nombra su cuenta en un campo `owner` en la raíz a la forma `owners`, como un diff revisable |
| Precondición | Existe un fichero de configuración, se resuelve y nombra su cuenta en un campo `owner` en la raíz |
| Postcondición de éxito | Cada fichero convertido se ha mostrado, o se ha escrito en su sitio conservando los comentarios y el orden |
| Postcondición de fallo | No se escribe ningún fichero; se notifica el motivo y la ejecución termina con `2` |
| Comando | `octoform config migrate` |

<a id="specification-diagram"></a>
## Diagrama de la especificación

![Diagrama UML de estados que especifica la conversación de migrateConfiguration](../../../../_assets/diagrams/uc-migrate-configuration.svg)

[Abrir el código fuente PlantUML](../../../../_assets/diagrams/sources/uc-migrate-configuration.puml)

<a id="detailed-conversation"></a>
## Conversación detallada

| Turno | Parte | Intercambio |
| --- | --- | --- |
| 1 | Autor de políticas | Pide convertir un fichero que nombra su cuenta en un campo `owner` en la raíz |
| 2 | Octoform | Lee el documento, y rechaza uno que ya declare `owners` o no nombre ningún `owner`: no hay nada que migrar |
| 3 | Octoform | Busca ficheros importados que declaren `repos` en su raíz, y los convierte junto con el fichero nombrado |
| 4 | Octoform | Imprime cada fichero convertido y no cambia nada, porque previsualizar es el comportamiento por defecto |
| 5 | Autor de políticas | Se queda con la vista previa, o pide `--write` |
| 6 | Octoform | Comprueba que ningún fichero tenga cambios sin confirmar en git, y después los escribe todos, conservando comentarios, orden y formato |

<a id="why-turn-3-exists"></a>
## Por qué existe el turno 3

Un bloque `repos` en la raíz de un fichero importado se acepta junto a `owner` y se
rechaza junto a `owners`, porque un nombre de repositorio suelto no identifica nada
cuando puede haber más de una cuenta en el alcance. Convertir solo el fichero nombrado
produciría, por tanto, una configuración que ya no carga.

El caso de uso convierte también esas importaciones: su bloque `repos` pasa debajo de la
misma cuenta. Una importación que declare a la vez `owners` y un `repos` en la raíz se
rechaza y se nombra, porque nada en ella dice a qué cuenta pertenecen esos
repositorios.

Las importaciones que no tienen repositorios en su raíz (que declaran `types`,
`classify`, `audit` o `defaults`) se dejan como están.

> [!NOTE]
> **Esto cambió en 0.5.0**
>
> En `0.4.1` el caso de uso rechazaba una configuración con una importación así y
> nombraba los ficheros que había que mover a mano.

<a id="why-previewing-is-the-default"></a>
## Por qué previsualizar es lo predeterminado

La conversión reescribe un fichero que se espera que el autor tenga bajo control de
versiones. Que lo predeterminado sea una vista previa significa que la forma destructiva
hay que pedirla, y la herramienta rechaza `--write` cuando alguno de los ficheros tiene
cambios sin confirmar en un árbol de trabajo de git. Todos se comprueban antes de
escribir el primero. Fuera de un árbol de trabajo no hay nada que comprobar, y la
ejecución lo dice. Cuando `git` no se puede ejecutar o falla, los ficheros no se
pueden comprobar y no se escribe nada.

<a id="why-migration-is-optional"></a>
## Por qué la migración es opcional

Un fichero de un solo propietario conserva exactamente su significado en esta versión y
produce los mismos planes. La conversión se ofrece porque la forma de varios
propietarios es donde viven las demás funciones de la versión, no porque la forma antigua
esté obsoleta.

<a id="internal-states"></a>
## Estados internos

| Estado | Descripción | Responsabilidad |
| --- | --- | --- |
| `RequestingConversion` | El autor ha preguntado, no se ha leído nada | Establecer si la conversión se aplica en absoluto |
| `CheckingImports` | Se están examinando los ficheros importados | Encontrar todos los ficheros que tienen que moverse con el nombrado |
| `Previewing` | Se está presentando el documento convertido | Mostrar el resultado entero, no escribir nada |
| `Deciding` | El autor está eligiendo si comprometerse con él | Dejar la decisión en manos del autor |

<a id="connection-with-the-operator-context"></a>
## Conexión con el contexto del operador

- `NO_CONFIGURATION` → `migrateConfiguration()` → `CONFIGURATION_RESOLVED`
- `NO_CONFIGURATION` → `migrateConfiguration()` → `NO_CONFIGURATION` cuando no hay nada
  que convertir, no se puede convertir un fichero o se rechaza `--write`

El caso de uso incluye [`validateConfiguration()`](validate-configuration.md): un
documento que no se resuelve no se puede convertir, porque la conversión tiene que saber
lo que significa.

<a id="vocabulary"></a>
## Vocabulario

El **autor de políticas** pide, revisa, confirma.
**Octoform** resuelve, informa, previsualiza, convierte. Mueve bloques; no vuelve a
serializar, porque volver a serializar descartaría los comentarios que hacen revisable
una configuración.

<a id="references"></a>
## Referencias

- [`octoform config`](../../../commands/config.md)
- [Composición de documentos](../../../configuration/document-composition.md)
- [`validateConfiguration()`](validate-configuration.md)
