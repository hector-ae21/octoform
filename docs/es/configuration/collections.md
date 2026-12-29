---
title: Etiquetas e hitos
description: Declara las etiquetas e hitos de un repositorio, cámbiales el nombre sin crear duplicados y elimina uno solo cuando lo dices.
nav: Labels y milestones
---

Dos colecciones que se comportan igual: ambas se emparejan por nombre, ambas admiten
el cambio de nombre y ambas eliminan una entrada solo cuando una política dice `mode: absent`.

```yaml title="octoform.yml"
owner: example-org

defaults:
  labels:
    - name: bug
      color: '#D73A4A'
      description: Something is broken
    - name: needs-triage
      color: '#FBCA04'
      rename_from: [triage, untriaged]
    - name: wontfix
      mode: absent

  milestones:
    - title: 'Next release'
      description: Work committed to the next tagged version
      due: '2026-12-01'
      state: open
```

## `labels`

**Forma:** una lista opcional de objetos de etiqueta en cualquier capa de la política. Una capa
más específica sustituye la lista en lugar de fusionarse con ella.

| Campo | Obligatorio | Significado |
| --- | --- | --- |
| `name` | Sí | La identidad de la etiqueta |
| `color` | No | Hexadecimal, con o sin la `#` inicial |
| `description` | No | |
| `rename_from` | No | Nombres que esta etiqueta puede tener ahora |
| `mode` | No | `present` (el predeterminado) o `absent` |

## `milestones`

**Forma:** una lista opcional de objetos de hito en cualquier capa de la política, que se sustituye
del mismo modo.

| Campo | Obligatorio | Significado |
| --- | --- | --- |
| `title` | Sí | La identidad del hito |
| `description` | No | |
| `due` | No | Una fecha, `YYYY-MM-DD` |
| `state` | No | `open` o `closed` |
| `rename_from` | No | Títulos que este hito puede tener ahora |
| `mode` | No | `present` (el predeterminado) o `absent` |

## `rename_from`

Sin él, una etiqueta renombrada se lee como ausente, y al volver a crearla quedan dos
etiquetas donde el fichero describe una.

```yaml
labels:
  - name: needs-triage
    rename_from: [triage, untriaged]
```

La lista nombra cómo **puede llamarse ahora** la entrada. Octoform busca
primero el nombre declarado y solo después cada nombre de la lista, en orden,
y cambia el nombre del primero que encuentra.

Buscar antes el nombre declarado consigue dos cosas. Un `rename_from` obsoleto es
inofensivo (una vez hecho el cambio de nombre, las ejecuciones posteriores encuentran el nombre nuevo y los
antiguos no encuentran nada, así que no hace falta quitarlos). Y un repositorio que
casualmente tenga **los dos** nombres conserva los dos: renombrar `a` como `b` cuando `b`
ya existe deja `a` como está en lugar de fundir dos entradas en una.

Una entrada que no coincide con el nombre declarado ni con ninguno de la lista se
crea, porque para el fichero no existe.

<a id="colors-and-dates"></a>
## Colores y fechas

El color de una etiqueta se compara sin la `#` inicial y sin distinguir mayúsculas, así que
`#D73A4A`, `D73A4A` y `d73a4a` son el mismo color y ninguno se considera desviación
respecto a los otros.

El `due` de un hito es un día del calendario. GitHub lo guarda como marca de tiempo y elige
la hora por su cuenta, así que la comparación es por el día en UTC y no por el instante:
un hito no se considera desviado porque GitHub haya elegido otra hora.

> [!NOTE]
> **Corregido en 1.0.1**
>
> `1.0.0` enviaba la medianoche en UTC, que GitHub guarda como el día anterior, así que el
> hito se volvía a planificar en cada ejecución. Un `due` que no es una fecha ahora
> bloquea solo ese hito.

<a id="removing-an-entry"></a>
## Eliminar una entrada

```yaml
labels:
  - name: wontfix
    mode: absent
```

Eliminar una etiqueta la quita de todas las issues y pull requests que la llevaban, y
GitHub no guarda dónde había estado. Se notifica como `destructive`.

Quitar la entrada de la lista YAML **no** elimina nada. Hay que escribir `mode:
absent`, por la misma razón por la que hay que escribir `none` para
revocar un [acceso](access.md#revocation-is-a-word-not-a-deletion).

Cerrar un hito no es eliminarlo: `state: closed` conserva el hito y
todo lo que tiene asociado.

<a id="undeclared-entries-are-left-alone"></a>
## Las entradas no declaradas no se tocan

Una etiqueta o un hito que la configuración no menciona no se toca, y
no se notifica como desviación. La configuración describe lo que gestiona, no un
inventario exhaustivo del repositorio.

<a id="recovery"></a>
## Recuperación

- Una entrada renombrada: declara el nombre antiguo y pon el nuevo en `rename_from`.
- Un color, descripción, fecha de vencimiento o estado cambiados: declara el valor anterior.
- Una etiqueta eliminada: volver a crearla restaura la etiqueta. No restaura su
  sitio en las issues que marcaba, algo que GitHub no conservó.
- Un hito eliminado: volver a crearlo restaura el hito, no la pertenencia de las
  issues a él.
