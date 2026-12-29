---
title: Ajustes de Actions del repositorio
description: Decide qué workflows se ejecutan, qué pueden hacer y cuánto tiempo se conservan sus resultados, con Octoform.
---

El bloque `actions` establece cómo funciona GitHub Actions en un repositorio. No
crea, cambia ni ejecuta workflows.

> [!NOTE]
> **Disponible desde 0.6.0**
>

## `actions`

**Forma:** objeto opcional dentro de cualquier capa de la política.

```yaml
defaults:
  actions:
    enabled: true
    allowed_actions: selected
    selected_actions:
      github_owned: true
      verified: false
      patterns: ['example-org/*']
    sha_pinning_required: true
    workflow_permissions:
      default: read
      can_approve_pull_requests: false
    fork_pull_requests:
      approval: all_external_contributors
    retention_days: 30
```

Todas las claves son opcionales. Octoform lee y cambia solo las claves que escribes. GitHub
reemplaza algunos de estos ajustes en grupo; en esos casos, Octoform devuelve el valor
guardado de cada clave que has omitido.

Los booleanos y los números no deben ir entrecomillados. `retention_days: '30'` se rechaza al
cargar la configuración.

<a id="what-may-run"></a>
## Qué se puede ejecutar

| Campo | Valor | Significado |
| --- | --- | --- |
| `enabled` | Booleano | Si los workflows se ejecutan |
| `allowed_actions` | `all`, `local_only`, `selected` | Qué actions y workflows reutilizables puede usar un workflow |
| `selected_actions.github_owned` | Booleano | Permite las actions publicadas por GitHub |
| `selected_actions.verified` | Booleano | Permite las actions de creadores que GitHub ha verificado |
| `selected_actions.patterns` | Lista | Permite lo que coincida, como `example-org/*` |
| `sha_pinning_required` | Booleano | Exige un SHA de commit completo en cada action |

`selected_actions` necesita `allowed_actions: selected` en la política resuelta. Sin él
se rechaza la configuración.

`patterns` es completa cuando la escribes: un patrón guardado que no figure en la lista se elimina.
GitHub documenta esta lista solo para repositorios públicos.

<a id="what-a-workflow-may-do"></a>
## Qué puede hacer un workflow

| Campo | Valor | Significado |
| --- | --- | --- |
| `workflow_permissions.default` | `read`, `write` | Permiso con el que empieza `GITHUB_TOKEN` |
| `workflow_permissions.can_approve_pull_requests` | Booleano | Si un workflow puede crear y aprobar pull requests |
| `access_level` | `none`, `user`, `organization` | Quién puede usar las actions y los workflows de un repositorio privado |

<a id="pull-requests-from-forks"></a>
## Pull requests desde forks

| Campo | Valor | Significado |
| --- | --- | --- |
| `fork_pull_requests.approval` | `first_time_contributors_new_to_github`, `first_time_contributors`, `all_external_contributors` | De quién son los pull requests que necesitan aprobación antes de que se ejecuten sus workflows |
| `fork_pull_requests.private.run_workflows` | Booleano | Ejecuta workflows desde forks de un repositorio privado |
| `fork_pull_requests.private.send_write_tokens` | Booleano | Da a esos workflows un token con permiso de escritura |
| `fork_pull_requests.private.send_secrets_and_variables` | Booleano | Les da secretos y variables |
| `fork_pull_requests.private.require_approval` | Booleano | Pide aprobación antes de que se ejecuten |

`access_level` y las claves `private` solo existen para repositorios privados e internos. En
uno público se bloquean, y el plan dice por qué. Ponlas en un tipo o en una entrada de
repositorio en lugar de en `defaults`.

<a id="retention-and-cache"></a>
## Conservación y caché

| Campo | Valor | Significado |
| --- | --- | --- |
| `retention_days` | Número entero | Días que se conservan los artefactos y los registros |
| `cache.retention_days` | Número entero | Días que se conserva una entrada de caché sin usar |
| `cache.size_gb` | Número entero | Límite de tamaño de la caché |

GitHub indica el plazo de conservación más largo que puede tener un repositorio. Un valor mayor se bloquea.

<a id="openid-connect-subject"></a>
## Sujeto de OpenID Connect

Un proveedor en la nube puede confiar en un workflow por el sujeto de su token de OpenID Connect.
`oidc_subject` elige las claims que forman ese sujeto.

```yaml
repos:
  example-service:
    actions:
      oidc_subject:
        use_default: false
        claims: [repo, context]
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `use_default` | Booleano | Usa el sujeto que define GitHub |
| `claims` | Lista ordenada | Claims de un sujeto personalizado. Necesita `use_default: false` |
| `immutable` | Booleano | Identifica el repositorio con números que sobreviven a un cambio de nombre |

> [!WARNING]
> **Cambia primero el proveedor**
>
> Un sujeto nuevo deja de coincidir con las reglas de confianza escritas para el antiguo. Los workflows
> que inician sesión en el proveedor fallan hasta que sus reglas acepten el sujeto nuevo.

## Variables

```yaml
repos:
  example-service:
    actions:
      variables:
        NODE_VERSION: '24'
        OLD_NAME: { mode: absent }
```

Una variable es un valor de texto, así que entrecomilla los números. Octoform no toca las variables que no
nombras, y solo elimina una con `mode: absent`. GitHub no distingue mayúsculas en los nombres, y
Octoform tampoco.

> [!CAUTION]
> **Las variables no son secretos**
>
> Los planes, los registros y los planes guardados muestran sus valores. Pon una credencial en un
> [secreto](secrets.md).

<a id="secrets"></a>
## Secretos

```yaml
repos:
  example-service:
    actions:
      secrets:
        REGISTRY_TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY }
```

La configuración nombra la variable de entorno que contiene el valor. [Secretos](secrets.md)
explica cómo establecer, rotar y eliminar uno.

> [!NOTE]
> **Disponible desde 0.7.0**
>

<a id="risk"></a>
## Riesgo

`retention_days`, `cache` y añadir o cambiar una variable son cambios corrientes. El resto
es sensible, porque decide qué código se ejecuta y con qué acceso. Eliminar una variable
o un secreto es destructivo.

<a id="settings-fixed-by-the-organization"></a>
## Ajustes fijados por la organización

Una organización o una empresa puede fijar algunos de estos ajustes para sus repositorios. GitHub
solo lo dice cuando rechaza el cambio. Octoform notifica entonces ese cambio como bloqueado, no
como fallido, y continúa con los demás.

Para permitir que un ajuste se gestione aquí, cámbialo en los
[ajustes de Actions de la organización](organization-actions.md).
