---
title: Políticas de Actions
description: Indica qué eventos y qué personas pueden ejecutar un workflow, para un repositorio o para una organización entera.
---

> [!NOTE]
> **Disponible desde 1.2.0**
>

Una política de Actions decide si GitHub ejecuta un workflow, según el evento que lo ha desencadenado y quién lo ha provocado. GitHub las llama
políticas de protección de la ejecución de workflows.

Son distintas de los [ajustes `actions`](actions.md), que indican qué actions puede usar un workflow y qué puede hacer su token.

## `actions_policies`

**Forma:** lista opcional, en cualquier capa de la política y bajo `organization`.

```yaml title="octoform.yml"
version: 1
owners:
  example-org:
    organization:
      actions_policies:
        - name: only-known-events
          enforcement: evaluate
          repositories:
            include: [~ALL]
          allowed_events: [push, pull_request, schedule]
    repos:
      example-service:
        actions_policies:
          - name: releases
            workflows: [.github/workflows/release.yml]
            allowed_events: [workflow_dispatch]
            allowed_actors:
              teams: [release-managers]
```

| Campo | Tipo | Significado |
| --- | --- | --- |
| `name` | cadena | Obligatorio. Octoform identifica las políticas por él |
| `enforcement` | `active`, `evaluate` o `disabled` | Una política nueva es `active` cuando se omite |
| `workflows` | lista de cadenas | Rutas de los workflows que abarca. Todos los workflows cuando se omite |
| `exclude_workflows` | lista de cadenas | Rutas que no abarca |
| `allowed_events` | lista de cadenas | Eventos que pueden iniciar un workflow abarcado. Una lista vacía no permite ninguno |
| `allowed_actors` | objeto | Quién puede iniciar un workflow abarcado. Un objeto vacío no permite a nadie |
| `require_lockfile` | booleano | Si un workflow abarcado necesita sus entradas en [`actions.lock`][lockfile]. `false` elimina la regla |
| `repositories` | objeto | Solo bajo `organization`, y allí obligatorio. [Igual que en un conjunto de reglas de organización](organization-rulesets.md#repositories) |

### `allowed_events`

Los valores de `allowed_events` son los nombres de estos eventos de GitHub: `branch_protection_rule`,
`check_run`, `check_suite`, `create`, `delete`, `deployment`, `deployment_status`, `discussion`,
`discussion_comment`, `fork`, `gollum`, `image_version`, `issue_comment`, `issues`, `label`, `merge_group`,
`milestone`, `page_build`, `project`, `project_card`, `project_column`, `public`, `pull_request`,
`pull_request_review`, `pull_request_review_comment`, `pull_request_target`, `push`, `registry_package`,
`release`, `repository_dispatch`, `schedule`, `status`, `watch`, `workflow_call`, `workflow_dispatch` y
`workflow_run`.

### `allowed_actors`

| Campo | Contiene |
| --- | --- |
| `users` | Nombres de usuario. Un bot se escribe con su sufijo, como `dependabot[bot]` |
| `teams` | Slugs de equipos. Solo en una organización |
| `apps` | Slugs de apps |
| `roles` | Identificadores numéricos de roles de repositorio |

Un nombre que GitHub no conoce bloquea la política. Un equipo que crea la misma configuración no la bloquea: la política
lo espera.

<a id="try-it-before-it-blocks-anything"></a>
## Pruébala antes de que bloquee nada

Una política demasiado estrecha detiene workflows, incluidos los de publicación. Empieza con `evaluate`: GitHub muestra en
sus Insights lo que la política habría detenido, y no detiene nada.

1. Declara la política con `enforcement: evaluate` y aplícala.
2. Lee los resultados en Insights tras unos días de trabajo normal.
3. Cámbiala a `active`.

La referencia de GitHub cita `evaluate` para GitHub Enterprise. Si tu cuenta no lo tiene, prueba la política como `active` en
un repositorio que no sea importante.

Toda creación y todo cambio son [sensibles](../commands/plan.md), así que el plan los marca para que se revisen.

<a id="what-is-left-alone"></a>
## Qué no se toca

- Una clave que omites conserva su valor en GitHub. Las reglas que Octoform no conoce también se conservan, y el plan las nombra.
- Una política que no está declarada no se toca, y ninguna se elimina. Para retirar una, declárala `disabled` o
  elimínala en GitHub.
- Un repositorio nunca cambia una política que hereda de su organización.

<a id="permissions"></a>
## Permisos

| Ámbito | Permiso detallado |
| --- | --- |
| Repositorio | `Administration: write`, también para leer |
| Organización | `Administration: write` en la organización, también para leer |

Con un token clásico, `repo` y `admin:org`. Buscar un equipo también necesita permiso para leer los miembros de la organización.

<a id="related-pages"></a>
## Páginas relacionadas

- [Ajustes de Actions del repositorio](actions.md)
- [Ajustes de Actions de la organización](organization-actions.md)
- [Conjuntos de reglas de organización](organization-rulesets.md)

[lockfile]: https://docs.github.com/actions/concepts/security/workflow-dependency-lockfiles
