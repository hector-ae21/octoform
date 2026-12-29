---
title: Referencia de configuración
description: Recorre todos los campos y bloques de política que admite Octoform 1.0.
nav: Introducción a la configuración
---

Una configuración de Octoform declara el estado de GitHub que el operador quiere
gestionar. El fichero raíz solo requiere `owner`, o `version` y `owners` para
varias cuentas; todo valor de política omitido queda sin gestionar.

```yaml title="octoform.yml"
owner: your-account

defaults:
  merge:
    delete_branch_on_merge: true
```

<a id="configuration-map"></a>
## Mapa de la configuración

<a id="the-account"></a>
### La cuenta

| Área | Campos y decisiones |
| --- | --- |
| [Composición del documento](document-composition.md) | `owner`, `owners`, `imports`, `policies`, `exclude`, rutas relativas, importaciones circulares |
| [Selección y precedencia](selection-and-precedence.md) | `defaults`, `types`, `repos`, `type`, `manage`, anulaciones de tres estados |
| [Clasificación y auditoría](classification-and-audit.md) | `classify`, condiciones de las reglas, `audit`, hallazgos de solo lectura |
| [El bloque de organización](organization.md) | `organization.profile`, `organization.members`, alcance y riesgo |
| [Propiedades personalizadas](custom-properties.md) | Definiciones de `organization.properties` y valores de `properties` de los repositorios |
| [Conjuntos de reglas de organización](organization-rulesets.md) | `organization.rulesets` y los repositorios que seleccionan |
| [Equipos y miembros](teams.md) | `organization.teams`, anidamiento y quién está en cada uno |
| [Políticas de Actions](actions-policies.md) | `organization.actions_policies`: qué eventos y personas pueden ejecutar workflows |
| [Ajustes de Actions de la organización](organization-actions.md) | `organization.actions`, grupos de runners, variables y secretos |
| [Ajustes de seguridad de la organización](organization-security.md) | `organization.security`: configuraciones de seguridad, versiones inmutables, patrones de protección de push |
| [Acceso de Dependabot](dependabot.md) | `organization.dependabot`, los repositorios que puede leer y sus secretos |
| [Webhooks](webhooks.md) | `organization.webhooks` |
| [Secretos](secrets.md) | `organization.codespaces.secrets`, junto a los de Actions y Dependabot |
| [Revisión de código de Copilot](copilot.md) | `organization.copilot.code_review`: esfuerzo predeterminado y runner |
| [Límite de pull requests](interactions.md) | `organization.interactions.pull_request_cap` |
| [Roles de organización](roles.md) | `organization.roles`, concedidos a usuarios y equipos |

<a id="the-repository"></a>
### El repositorio

| Área | Campos y decisiones |
| --- | --- |
| [Ajustes del repositorio](repository-settings.md) | `features`, `merge`, metadatos de `repo`, visibilidad, estado de archivado y cambio de nombre |
| [Ajustes de seguridad](security-settings.md) | Dependabot, análisis de secretos y cómo saltárselo, notificación privada, configuración predeterminada de CodeQL y sus opciones, versiones inmutables |
| [Ramas y conjuntos de reglas](branches-and-rulesets.md) | `default_branch`, `ensure_branches`, conjuntos de reglas del repositorio y evidencias de capacidad |
| [Reglas de los conjuntos](ruleset-rules.md) | Cada destino, regla y actor con excepción que puede llevar un conjunto de reglas |
| [Protección de ramas clásica](branch-protection.md) | `branch_protection`, y por qué una rama usa un solo mecanismo |
| [Acceso al repositorio](access.md) | `access.users`, `access.teams` y cómo declarar una revocación |
| [Etiquetas e hitos](collections.md) | `labels`, `milestones`, `rename_from`, `mode: absent` |
| [Políticas de Actions](actions-policies.md) | `actions_policies`: qué eventos y personas pueden ejecutar workflows |
| [Ajustes de Actions del repositorio](actions.md) | `actions`: qué se puede ejecutar, con qué acceso y cuánto tiempo se conservan los resultados |
| [Entornos](environments.md) | `environments`: creación, protección, variables y secretos |
| [Secretos](secrets.md) | De dónde sale el valor de un secreto y cómo rotarlo |
| [Acceso de Dependabot](dependabot.md) | `dependabot.secrets` |
| [Webhooks](webhooks.md) | `webhooks`: eventos, formato y secreto de cada uno |
| [Referencias automáticas](autolinks.md) | `autolinks`: referencias que enlazan a otro sistema |
| [Claves de despliegue](deploy-keys.md) | `deploy_keys`: claves públicas que dan acceso a un repositorio |
| [Revisión de código de Copilot](copilot.md) | `copilot.code_review`: esfuerzo, filtro y lo que una revisión puede usar |
| [Límite de pull requests](interactions.md) | `interactions.pull_request_cap`: pull requests abiertos por persona y quién queda exento |
| [GitHub Pages](pages.md) | `pages`: cómo se construye el sitio, su dominio y HTTPS |
| [Ficheros](files.md) | Siembra segura de ficheros del repositorio con `create-if-missing` |

[`octoform edit`](../commands/edit.md) puede cambiar por ti uno de estos ajustes, en el fichero y en
GitHub.

La pertenencia a la organización es la única área que deliberadamente no es declarativa.
Consulta [`octoform members`](../commands/members.md). Las acciones que ocurren una sola vez, como ejecutar un
workflow, son [operaciones](../commands/ops.md).

<a id="common-field-contract"></a>
## Contrato común de los campos

Cada página de campo responde a las mismas preguntas operativas:

1. **Forma:** dónde aparece el campo y qué valores admite.
2. **Omisión:** si un valor ausente o `null` queda sin gestionar.
3. **Resolución:** qué capa de precedencia aporta el valor efectivo.
4. **Observación:** qué evidencia de GitHub lee Octoform antes de planificar.
5. **Plan:** cómo aparecen la desviación, los avisos y las operaciones bloqueadas.
6. **Aplicación:** qué endpoint o mutación recibe un cambio ejecutable.
7. **Recuperación:** cómo restaurar el ajuste o dejar de gestionarlo.

<a id="value-semantics"></a>
## Semántica de los valores

Escribe cada valor con su propio tipo. Un valor de otro tipo se rechaza al cargar el fichero:

| Clase | Escribe | No |
| --- | --- | --- |
| Sí o no | `true`, `false` | `yes`, `on`, `'true'` |
| Número | `2` | `'2'` |
| Texto que parece otra cosa | `'2024'`, `'000000'`, `'true'` | `2024`, `000000`, `true` |

> [!NOTE]
> **Cambiado en 0.9.0**
>
> Las versiones anteriores enviaban a GitHub un valor así tal cual.

Los valores escalares de una política tienen tres estados:

| Valor declarado | Significado |
| --- | --- |
| Un valor concreto | Gestiona el campo y converge a ese valor. |
| `null` | Cancela un valor heredado en esta capa más específica. |
| Omitido | No introduce ningún valor en esta capa. |

Tras la resolución, tanto `null` como la omisión significan que el campo efectivo no
se gestiona. Las listas como `rulesets`, `environments` y `files` se comparan
según las reglas propias de cada recurso; no son interruptores escalares. Un
bloque vacío, como `access:` sin nada debajo,
[no dice nada](document-composition.md#empty-is-not-null): no cancela
lo que hereda.

Como `null` ya tiene un uso, cada recurso que se puede *eliminar* tiene su
propia palabra para ello, y cada una hay que escribirla:

| Para eliminar | Escribe |
| --- | --- |
| La concesión a un colaborador o a un equipo | `none` |
| Una etiqueta, hito, equipo, definición de propiedad, entorno, variable, secreto, webhook, referencia automática, clave de despliegue o sitio de Pages | `mode: absent` |
| El valor de una propiedad personalizada de un repositorio | `''` o `[]` |

Borrar una línea del fichero nunca elimina nada.

Consulta los [conceptos fundamentales](../concepts/index.md) para ver ejemplos resueltos de precedencia y
el [comando plan](../commands/plan.md) para interpretar la diferencia resultante.

<a id="names-and-paths"></a>
## Nombres y rutas

> [!NOTE]
> **Cambiado en 1.3.1**
>

Una petición nombra un recurso por su dirección, así que `.` y `..` la enviarían a
otro. Una configuración que contenga cualquiera de los dos se rechaza al cargarse,
y el mensaje nombra la clave:

- como nombre de un repositorio, una rama, un entorno, una etiqueta, un usuario, un
  equipo, una app o una propiedad personalizada, incluido `rename_from`;
- como segmento de un `files[].path` o de un `file_exists`, como `./a` o `a/../b`.
  Escribe la ruta sin él.

Un nombre de otro origen, como un argumento de un comando o lo que devuelve GitHub,
se comprueba al hacer la petición. Una petición cuya ruta resuelta difiere de la
escrita no se envía, y el mensaje empieza por `Not sent:`. El cambio que la
contiene falla, o su lectura se notifica como
[`read.failed`](../reference/codes.md#blocked-changes).

<a id="global-boundaries"></a>
## Límites globales

- Los repositorios archivados se notifican como omitidos y no reciben ninguna
  mutación planificada, salvo que la política los esté desarchivando.
- Un valor actual que no se puede leer produce un cambio bloqueado, no un valor supuesto.
- Octoform `1.x` nunca elimina un conjunto de reglas, entorno, rama, equipo,
  definición de propiedad o fichero de repositorio que no esté declarado. Solo se elimina donde una política
  lo indica.
- Los nombres de los planes del propietario no son configuración. La disponibilidad se deduce del tipo
  de propietario, la visibilidad, los permisos y las respuestas de GitHub.
- Una declaración que no corresponde al tipo de cuenta que la ha declarado se
  notifica, no se ignora en silencio. La mayoría son cambios bloqueados;
  [`classify.property`](../commands/inspect.md#declarations-that-do-not-apply)
  es una nota que `--strict` convierte en fallo.
