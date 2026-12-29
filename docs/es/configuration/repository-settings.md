---
title: Ajustes del repositorio
description: Gestiona las funciones, el comportamiento de fusión, los metadatos, la visibilidad y el estado de archivado de repositorios de GitHub con Octoform 1.0.
nav: Ajustes de repositorio
---

Los bloques `features`, `merge` y `repo` se corresponden sobre todo con la operación de GitHub para actualizar
repositorios. Octoform agrupa los cambios compatibles en una sola petición por
repositorio.

Cuatro de estos ajustes solo existen en la API GraphQL de GitHub y se leen y se
escriben ahí, y `features.discussions` se escribe ahí; están marcados
más abajo y explicados en
[ajustes que solo expone GraphQL](#settings-that-only-graphql-exposes).

## `features`

**Forma:** objeto opcional de interruptores dentro de cualquier capa de la política.

```yaml
defaults:
  features:
    issues: true
    wiki: false
    projects: false
    discussions: false
```

| Campo | Valor en GitHub | Transporte |
| --- | --- | --- |
| `issues` | `has_issues` | Actualización del repositorio por REST |
| `wiki` | `has_wiki` | Actualización del repositorio por REST |
| `projects` | `has_projects` | Actualización del repositorio por REST |
| `discussions` | `has_discussions` | Se lee por REST y se cambia por GraphQL |
| `sponsorships` | `hasSponsorshipsEnabled` | GraphQL |
| `pull_requests` | `hasPullRequestsEnabled` | GraphQL |

Cada campo admite `true`, `false` o `null`. Si se omite, el valor efectivo no cambia
salvo que se herede de una capa de política más amplia.

> [!NOTE]
> **Cambiado en 0.5.0**
>
> `features.discussions` estaba bloqueado en versiones anteriores porque la
> integración REST publicada no podía modificarlo. Ahora es un ajuste gestionado
> corriente. `features.sponsorships` y `features.pull_requests` son nuevos.

## `merge`

**Forma:** objeto opcional de interruptores dentro de cualquier capa de la política.

| Campo | Valor en GitHub |
| --- | --- |
| `allow_squash` | `allow_squash_merge` |
| `allow_merge_commit` | `allow_merge_commit` |
| `allow_rebase` | `allow_rebase_merge` |
| `allow_auto_merge` | `allow_auto_merge` |
| `allow_update_branch` | `allow_update_branch` |
| `delete_branch_on_merge` | `delete_branch_on_merge` |

```yaml
types:
  library:
    merge:
      allow_squash: true
      allow_merge_commit: false
      delete_branch_on_merge: true
```

<a id="merge-message-defaults"></a>
### Mensajes de fusión predeterminados

Lo que GitHub rellena de antemano en el título y el cuerpo del commit cuando se fusiona un pull
request.

| Campo | Valores admitidos |
| --- | --- |
| `squash_title` | `PR_TITLE`, `COMMIT_OR_PR_TITLE` |
| `squash_message` | `PR_BODY`, `COMMIT_MESSAGES`, `BLANK` |
| `merge_commit_title` | `PR_TITLE`, `MERGE_MESSAGE` |
| `merge_commit_message` | `PR_BODY`, `PR_TITLE`, `BLANK` |

```yaml
merge:
  allow_squash: true
  squash_title: PR_TITLE
  squash_message: PR_BODY
```

Los valores son la grafía propia de GitHub, en mayúsculas, y se envían sin cambios.
GitHub admite un mensaje solo junto con su título, así que declara
`squash_title` con `squash_message` y `merge_commit_title` con
`merge_commit_message`. Un mensaje declarado solo es un cambio bloqueado.

`plan` informa de cada campo por separado incluso cuando `apply` los agrupa en una sola
actualización del repositorio. Si esa petición falla, todos los campos agrupados reciben el
mismo resultado fallido, porque no se puede demostrar que ninguno haya tenido éxito por separado.

<a id="recovery"></a>
### Recuperación

Declara el valor booleano anterior y aplica un plan nuevo. Poner el campo a
`null` detiene la gestión futura, pero no deshace el valor ya guardado en
GitHub.

## `repo`

**Forma:** objeto opcional de atributos del repositorio dentro de cualquier capa de la política.

| Campo | Tipo | Operación al aplicar |
| --- | --- | --- |
| `description` | cadena o `null` | Actualización del repositorio |
| `homepage` | cadena o `null` | Actualización del repositorio |
| `topics` | lista de cadenas o `null` | Sustituir todos los topics |
| `allow_forking` | booleano o `null` | Actualización del repositorio |
| `web_commit_signoff_required` | booleano o `null` | Actualización del repositorio |
| `issue_creation` | `ALL`, `COLLABORATORS_ONLY` | GraphQL |
| `pull_request_creation` | `ALL`, `COLLABORATORS_ONLY` | GraphQL |
| `template` | booleano o `null` | Actualización del repositorio |
| `visibility` | `public`, `private` | Actualización del repositorio |
| `archived` | booleano o `null` | Actualización del repositorio |
| `name` | cadena o `null` | Cambio de nombre del repositorio |
| `rename_from` | lista de cadenas o `null` | Condición de seguridad del cambio de nombre |

```yaml
repos:
  octoform:
    repo:
      description: Declarative GitHub repository governance
      homepage: https://docs.harrechea.dev/es/octoform/
      topics: [github, governance, typescript]
```

Los topics se comparan como un conjunto, así que el orden por sí solo no es desviación. GitHub puede representar
una descripción o una página de inicio ausentes como una cadena vacía o como `null`; esas
representaciones no se consideran desviación entre sí.

Las descripciones, las páginas de inicio y los topics suelen ir bajo un repositorio concreto
porque describen un proyecto. Ponerlos en `defaults` o en un tipo se
admite, pero haría converger todos los repositorios seleccionados en los mismos metadatos.

<a id="the-four-guarded-changes"></a>
## Los cuatro cambios protegidos

`visibility`, `archived`, `template` y el cambio de nombre del repositorio no son metadatos
corrientes. Todos salvo `template` se notifican como `sensitive`, o como `destructive` cuando un repositorio
pasa a ser público, y el orden en que se aplican forma parte del contrato.

### `visibility`

```yaml
repos:
  example-prototype:
    repo:
      visibility: private
```

Hacer público un repositorio expone todo lo que hay en su historial, y hacerlo
privado lo oculta a quien no sea colaborador, incluidos forks y
estrellas. `internal` no es un valor admitido. Cambiar un repositorio que hoy es
`internal` se planifica con un aviso, porque GitHub no admite
`internal` como valor que establecer y el cambio no se puede deshacer desde la
configuración.

Hacer público un repositorio es [destructivo](../commands/apply.md#destructive-changes). Se envía
después de los conjuntos de reglas, la protección de ramas, el acceso y los entornos planificados del repositorio, y
no se envía cuando falla alguno de ellos.

El análisis de secretos, la notificación privada de vulnerabilidades, la configuración predeterminada del análisis de código, la aprobación de
pull requests desde forks y el [sitio de Pages](pages.md) van detrás, porque GitHub puede rechazarlos en un
repositorio privado. Si el repositorio no llega a ser público, no se envían.

Una protección que el plan notifica como bloqueada no lo detiene. Algunas solo existen en
repositorios públicos con el plan de la cuenta, y la siguiente ejecución las aplica. Lee los cambios
bloqueados antes de publicar.

### `archived`

Un repositorio archivado es de solo lectura. Octoform lo respeta en todas partes: un
repositorio archivado se notifica como omitido y no recibe ninguna modificación planificada,
salvo que su política declare `archived: false`.

Eso crea un requisito de orden, y Octoform lo cumple:

- **El desarchivado se envía primero**, y cualquier otro cambio en ese repositorio
  lo espera. No tiene sentido planificar trabajo sobre un repositorio que sigue
  siendo de solo lectura.
- **El archivado se envía al final**, y solo si todo lo demás ha ido bien. Archivar
  un repositorio cuyos otros cambios fallaron dejaría fijado un estado que nadie
  pidió.

<a id="name-and-rename_from"></a>
### `name` y `rename_from`

```yaml
repos:
  example-service:
    repo:
      name: example-payments
      rename_from: [example-service]
```

Cambiar el nombre de un repositorio cambia todas las URL que lo nombran. GitHub redirige, pero
nada reescribe un workflow, un submódulo ni una referencia a un paquete.

`rename_from` es una condición de seguridad, y aquí es obligatoria: un `name` sin
él es un cambio bloqueado. Cuando el nombre actual no está en la lista, el plan
notifica un cambio de nombre bloqueado en lugar de cambiar el nombre de un repositorio imprevisto. En
la [rama predeterminada](branches-and-rulesets.md#default_branch) la misma clave es
opcional.

El resto de los cambios del repositorio se aplican después del cambio de nombre, con el nombre
nuevo.

> [!WARNING]
> **Corregido en 0.5.1**
>
> `0.5.0` seguía usando el nombre antiguo después de cambiar el nombre de un repositorio, así que los cambios
> que venían a continuación en la misma ejecución podían fallar.

El cambio de nombre se asocia al repositorio que seleccionó la capa de la política, así que un
`repo.name` en `defaults` intentaría hacer converger todos los repositorios seleccionados en
un mismo nombre. Decláralo bajo `repos.<name>`.

<a id="settings-that-only-graphql-exposes"></a>
## Ajustes que solo expone GraphQL

Cuatro ajustes no tienen representación REST:

- `features.sponsorships`
- `features.pull_requests`
- `repo.issue_creation`
- `repo.pull_request_creation`

Solo se piden cuando una política gestiona alguno de ellos. Una configuración que
no menciona ninguno de los cuatro, y no cambia `features.discussions`, nunca
hace ninguna petición GraphQL.
Necesitan un token que GraphQL admita, y un cambio en uno de ellos se bloquea en lugar de
intentarse cuando no se ha podido leer la identidad de nodo del repositorio.

Un fallo de GraphQL se reduce al mismo estado ilegible que un fallo de REST, así que
el planificador lo bloquea por la misma razón sin saber qué transporte
lo observó. Consulta
[confianza y límites de los datos](../security/trust-and-data.md) para ver qué significa una respuesta
GraphQL parcial.

<a id="recovery-and-limits"></a>
## Recuperación y límites

Indica el valor anterior que quieras para restaurarlo. Omite o cancela el campo para
detener la gestión futura. Octoform no guarda un historial de los valores aplicados en
ejecuciones anteriores; GitHub y los registros de revisión del repositorio siguen siendo la fuente de recuperación.

Dos de los cambios protegidos no se pueden revertir del todo con una segunda ejecución. Hacer
público un repositorio privado no se puede deshacer en el sentido que importa: el
historial se pudo leer mientras fue público. Volver a cambiar el nombre restaura el nombre, pero
no nada de lo que se haya reconstruido contra el nuevo.
