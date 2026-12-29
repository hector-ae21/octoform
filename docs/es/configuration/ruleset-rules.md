---
title: Reglas de los conjuntos
description: Cada regla, destino y actor con excepción que puede llevar un conjunto de reglas, comunes a los conjuntos de repositorio y de organización.
nav: Reglas de los rulesets
---

Un conjunto de reglas es un destino, un grupo de reglas y una lista de quién puede saltárselas. Las
mismas tres partes aparecen tanto si el conjunto está en un repositorio como si la organización lo dirige a
repositorios, así que se describen una sola vez aquí.

- Los [conjuntos de reglas de repositorio](branches-and-rulesets.md#rulesets) declaran dónde vive un
  conjunto.
- Los [conjuntos de reglas de organización](organization-rulesets.md) añaden lo único que no puede tener uno
  de repositorio: una forma de decir a qué repositorios llega.

<a id="targets"></a>
## Destinos

Exactamente una clave de destino indica qué gobierna el conjunto, y el nombre de la clave dice
cuál. No hay un campo `target` aparte, porque entonces un fichero podría decir
`target: tag` junto a una lista de ramas y nada podría resolver la
contradicción.

| Clave | Tipo | Gobierna |
| --- | --- | --- |
| `target_branches` | lista de cadenas | Nombres o patrones de ramas |
| `target_tags` | lista de cadenas | Nombres o patrones de etiquetas de Git |
| `target_pushes` | booleano | El repositorio entero. No coincide con ninguna referencia. |

`exclude` quita referencias de lo que haya coincidido.

Dos comodines son propios de GitHub y se pasan sin traducir:
`~DEFAULT_BRANCH` y `~ALL`. Cualquier otro nombre simple se convierte en `refs/heads/<name>`
o `refs/tags/<name>` al llegar a la API, así que una política escribe `main` en lugar
de una ruta de referencia.

```yaml
rulesets:
  - name: protected-releases
    target_tags: ['v*']
    exclude: ['v0.*']
    enforcement: active
    block_deletion: true
```

<a id="enforcement"></a>
## Aplicación de las reglas

| Valor | Significado |
| --- | --- |
| `active` | Las reglas bloquean. Un conjunto nuevo recibe este valor cuando la política no dice nada. |
| `evaluate` | Informa de lo que se habría bloqueado, sin bloquearlo. GitHub lo ofrece solo en algunos planes. |
| `disabled` | El conjunto existe y no hace nada. |

Un conjunto existente conserva su modo de aplicación guardado cuando la política no
declara ninguno. Lo mismo vale para `exclude`, mientras el destino no cambie.

> [!WARNING]
> **Corregido en 0.5.1**
>
> `0.5.0` trataba las dos omisiones como un valor. Una actualización podía activar un
> conjunto de reglas que alguien había desactivado, y descartar sus exclusiones.

<a id="rules"></a>
## Reglas

Todas las claves son opcionales, y solo se compara la que se declara. Una regla que Octoform
no modela, y una regla que la política simplemente no menciona, sobreviven ambas intactas a una
actualización. Consulta [qué conserva una actualización](#what-an-update-keeps).

Octoform compara una clave declarada con lo que la actualización dejaría guardado. Así que un
valor escrito con su valor predeterminado no es un cambio:

- `negate: false` o un `name` vacío en un [patrón](#patterns);
- una clave de una regla que la política desactiva, como `required_approvals: 2`
  junto a `require_pull_request: false`;
- un `copilot_code_review` que declara solo uno de sus dos campos, cuando el
  otro está desactivado.

> [!WARNING]
> **Corregido en 0.5.2**
>
> `0.5.1` comparaba el valor tal como estaba escrito, así que cada uno de estos planificaba el
> mismo cambio en cada ejecución.

### Pull requests

| Clave | Tipo |
| --- | --- |
| `require_pull_request` | booleano |
| `required_approvals` | número |
| `dismiss_stale_reviews` | booleano |
| `require_code_owner_review` | booleano |
| `require_last_push_approval` | booleano |
| `require_thread_resolution` | booleano |
| `allowed_merge_methods` | lista de `merge`, `squash`, `rebase` |

Cualquiera de las claves de configuración implica la regla de pull request. `required_approvals:
0` sigue exigiendo pasar por un pull request; no exige ninguna aprobación en él.

<a id="status-checks-and-deployments"></a>
### Comprobaciones de estado y despliegues

| Clave | Tipo | Significado |
| --- | --- | --- |
| `required_checks` | lista de cadenas | Nombres de las comprobaciones que deben pasar |
| `strict_required_checks` | booleano | La rama tiene que estar antes al día |
| `checks_not_enforced_on_create` | booleano | Permite crear una rama sin que las comprobaciones se hayan ejecutado |
| `required_deployments` | lista de cadenas | Entornos que deben tener un despliegue correcto |

<a id="ref-lifecycle"></a>
### Ciclo de vida de las referencias

| Clave | Tipo | Significado |
| --- | --- | --- |
| `block_creation` | booleano | Rechaza crear una referencia que coincida |
| `block_update` | booleano | Rechaza actualizar una referencia que coincida |
| `allow_fetch_and_merge` | booleano | Permite una actualización que estaría bloqueada cuando es un fetch y merge |
| `block_deletion` | booleano | |
| `block_force_push` | booleano | |
| `require_linear_history` | booleano | |
| `require_signatures` | booleano | |

GitHub no tiene un «desactivado» para una regla, solo su ausencia. Escribir `block_force_push:
false` es como lo dice una política, y Octoform traduce las dos formas al
llegar a la API.

<a id="merge-queue"></a>
### Cola de fusión

```yaml
rulesets:
  - name: queue-the-default-branch
    target_branches: ['~DEFAULT_BRANCH']
    merge_queue:
      merge_method: SQUASH
      grouping_strategy: ALLGREEN
      max_entries_to_build: 5
      max_entries_to_merge: 5
      min_entries_to_merge: 1
      min_entries_to_merge_wait_minutes: 5
      check_response_timeout_minutes: 60
```

`merge_method` es `MERGE`, `SQUASH` o `REBASE`, y `grouping_strategy` es `ALLGREEN` o `HEADGREEN`.

`merge_queue` es una regla exclusiva de los conjuntos de reglas de repositorio. Un conjunto de organización que
declare una se bloquea indicando el motivo: la regla de cola de fusión no está entre las
reglas que puede llevar un conjunto de organización.

<a id="scanning-and-review"></a>
### Análisis y revisión

| Clave | Tipo | Significado |
| --- | --- | --- |
| `required_code_scanning` | lista de objetos | Por herramienta: `tool`, `alerts_threshold`, `security_alerts_threshold` |
| `require_license_compliance_scanning` | booleano | |
| `copilot_code_review` | objeto | `review_draft_pull_requests`, `review_on_push` |

`alerts_threshold` es `none`, `errors`, `errors_and_warnings` o `all`.
`security_alerts_threshold` es `none`, `critical`, `high_or_higher`,
`medium_or_higher` o `all`.

<a id="patterns"></a>
### Patrones

Cinco reglas comparan texto con un patrón y comparten una misma forma:

| Clave | Compara |
| --- | --- |
| `commit_message_pattern` | El mensaje del commit |
| `commit_author_email_pattern` | La dirección de correo del autor |
| `committer_email_pattern` | La dirección de correo de quien hace el commit |
| `branch_name_pattern` | El nombre de la rama |
| `tag_name_pattern` | El nombre de la etiqueta de Git |

| Campo | Tipo | Significado |
| --- | --- | --- |
| `operator` | `starts_with`, `ends_with`, `contains`, `regex` | |
| `pattern` | cadena | |
| `negate` | booleano | Coincide con todo lo que el patrón no |
| `name` | cadena | Lo muestra GitHub cuando la regla rechaza un push |

```yaml
commit_message_pattern:
  operator: regex
  pattern: '^(feat|fix|docs|chore)(\(.+\))?: .+'
  name: Conventional commit subject
```

<a id="file-restrictions"></a>
### Restricciones de ficheros

| Clave | Tipo |
| --- | --- |
| `restricted_file_paths` | lista de cadenas con globs de rutas |
| `restricted_file_extensions` | lista de cadenas |
| `max_file_size` | número, en megabytes |
| `max_file_path_length` | número, en caracteres |

<a id="required-workflows"></a>
### Workflows requeridos

```yaml
required_workflows:
  - path: .github/workflows/verify.yml
    repository: example-org/shared-workflows
    ref: main
workflows_not_enforced_on_create: true
```

| Campo | Obligatorio | Significado |
| --- | --- | --- |
| `path` | Sí | Ruta del fichero de workflow desde la raíz de su repositorio |
| `repository` | No | `owner/name` del que lo contiene, nunca solo el nombre. Por defecto, este repositorio. |
| `repository_id` | No | El identificador numérico de ese repositorio |
| `ref` | No | Rama o etiqueta de Git de la que tomar el fichero |
| `sha` | No | Commit del que tomar el fichero |

GitHub identifica el repositorio del workflow por su identificador numérico y no por su nombre,
así que `repository` se resuelve antes de poder enviar la regla. Un nombre que no se
resuelve bloquea el conjunto entero en lugar de esa sola regla: enviar el resto
crearía un conjunto de reglas que impone todo lo que se le pidió y no deja pasar
a nadie.

Escribir `repository_id` directamente evita la búsqueda, y es la única forma de
nombrar un repositorio que el token no puede leer.

<a id="bypass-actors"></a>
## Actores con excepción

```yaml
rulesets:
  - name: protect-main
    target_branches: [main]
    block_force_push: true
    bypass:
      - users: [release-bot]
        teams: [platform]
      - mode: pull_request
        roles: [5]
```

**Forma:** una lista de grupos. Cada grupo indica un modo y los actores que
se saltan las reglas en él. Agrupar por modo evita que el caso habitual (una excepción concedida a
varias personas) repita el modo en cada línea.

| Campo | Tipo | Significado |
| --- | --- | --- |
| `mode` | `always`, `pull_request`, `exempt` | Por defecto `always`. |
| `users` | lista de cadenas | Nombres de usuario de GitHub |
| `teams` | lista de cadenas | Slugs de equipos. Solo repositorios de organización. |
| `apps` | lista de cadenas | Slugs de GitHub Apps |
| `roles` | lista de números | Identificadores de roles de repositorio |
| `deploy_keys` | booleano | Todas las claves de despliegue del repositorio, que GitHub concede como un solo actor |
| `organization_admins` | booleano | Propietarios de la organización. Solo repositorios de organización. |

`pull_request` deja pasar al actor solo en un pull request, y GitHub lo admite
solo en conjuntos de reglas de rama. `exempt` se salta las reglas por completo y no escribe ninguna entrada
de excepción en el registro de auditoría, así que es el único modo que no deja rastro de haberse
usado.

<a id="why-roles-are-numbers"></a>
### Por qué los roles son números

Todo lo de esa tabla se nombra salvo `roles`. Los endpoints de conjuntos de reglas de GitHub
reciben un rol de repositorio como identificador numérico, y su API REST no tiene ninguna ruta que
relacione el nombre de un rol de repositorio con uno; solo se pueden listar los roles de *organización*.
Así que lo que escribe una política es el número, en lugar de un nombre que Octoform tendría
que traducir con una tabla que no puede verificar.

Los [roles de organización](roles.md) sí tienen ese listado, y por eso esos se
declaran por nombre.

<a id="names-are-resolved-while-reading"></a>
### Los nombres se resuelven al leer

Los usuarios, equipos y apps se resuelven a los identificadores que reciben los endpoints de GitHub antes de
enviar nada. Un nombre que no se resuelve a nada es una línea bloqueada en el plan,
que nombra al actor, en lugar de una excepción lanzada a mitad de una aplicación.

La línea enumera cada actor tal como lo declara la política, con el modo cuando no es
`always`. El motivo dice cuál no se ha encontrado:

```text
    rulesets.protect-main: (unset) -> branch: main; no deletion; bypass: user:release-bot, team:platform (pull_request), RepositoryRole 5 (pull_request)  [skipped: no team called "platform"]
```

> [!NOTE]
> **Cambiado en 0.5.2**
>
> `0.5.1` imprimía solo la clase de un actor que no encontraba, como
> `Team`.

<a id="what-an-update-keeps"></a>
## Qué conserva una actualización

El endpoint de GitHub para actualizar conjuntos de reglas reemplaza el conjunto entero, y un
parámetro de regla omitido vuelve a su valor predeterminado. Enviar solo lo que menciona una política
desharía por tanto todo lo demás que tuviera el conjunto, incluido lo que Octoform
no modela.

Octoform lee el conjunto existente, pone encima las claves declaradas y envía
la unión. Esto sobrevive cuando la política calla:

- cada regla que la política no menciona, esté modelada o no;
- cada parámetro de una regla, incluidos los que no describe ninguna clave, como
  `ignored_file_paths` o `required_reviewers`;
- la GitHub App a la que está ligada una comprobación requerida, mientras esa comprobación siga siendo
  requerida. Una comprobación que añadas no está ligada a ninguna, y ninguna clave declara la vinculación;
- la lista de excepciones, el modo de aplicación y las referencias excluidas.

Lo que *sí* se declara sustituye a lo guardado: una lista `bypass` sustituye la
lista de excepciones entera, y `required_checks` la lista entera de comprobaciones.

El plan describe el conjunto de reglas tal como quedará guardado, así que una línea nombra también los
ajustes conservados. Lo que no describe ninguna clave se cuenta como no gestionado:

```text
    rulesets.protect-main: branch: main; except old; disabled; 1 approval(s); no force-push; 1 unmanaged parameter(s) -> branch: main; except old; disabled; 1 approval(s); checks: verify; no force-push; no deletion; 1 unmanaged parameter(s)
```

> [!WARNING]
> **Corregido en 0.5.1**
>
> `0.5.0` conservaba las reglas enteras pero descartaba los parámetros que no modela y
> la app a la que estaba ligada una comprobación requerida. No se restauran automáticamente:
> revisa los conjuntos de reglas que actualizó una versión anterior.

> [!WARNING]
> **Corregido en 0.5.0**
>
> Las versiones anteriores no conservaban nada. Una actualización eliminaba las reglas que Octoform
> no modelaba y las que la política no mencionaba, sin que nada en el plan lo
> dijera. En la misma versión se corrigieron dos defectos relacionados: una clave
> no declarada se trataba como una petición del valor predeterminado de GitHub, lo que hacía que cada ejecución propusiera
> quitar aprobaciones por las que nadie había preguntado; y dos listas distintas de
> objetos de la misma longitud se comparaban como idénticas, así que una regla que había cambiado
> podía leerse como sin cambios.

<a id="recovery"></a>
## Recuperación

Declara los valores que quieras y vuelve a ejecutar. Octoform nunca elimina un conjunto de reglas
que la configuración no nombre, así que un conjunto no deseado creado por una
política anterior hay que borrarlo en GitHub tras revisarlo.

Cambiar el nombre de un conjunto declarado crea un segundo: el nombre es la identidad con la que se
busca el recurso existente.
