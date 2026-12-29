---
title: Ajustes de Actions de la organización
description: Establece las reglas, los grupos de runners y las variables de GitHub Actions de toda una organización con Octoform.
---

`organization.actions` establece cómo funciona GitHub Actions en toda la organización. El
[bloque de repositorio](actions.md) lo establece para un repositorio, dentro de lo que permite
la organización.

> [!NOTE]
> **Disponible desde 0.6.0**
>
> Una cuenta personal no tiene ajustes de organización, así que en ella se bloquea
> el bloque entero. Usa en su lugar el bloque de repositorio.

## `organization.actions`

**Forma:** objeto opcional dentro de `organization`.

```yaml
organization:
  actions:
    enabled_repositories: all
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

Todas las claves son opcionales. Octoform lee y cambia solo las claves que escribes.

<a id="which-repositories-run-actions"></a>
## Qué repositorios ejecutan Actions

| Campo | Valor | Significado |
| --- | --- | --- |
| `enabled_repositories` | `all`, `none`, `selected` | Dónde pueden ejecutarse los workflows |
| `repositories` | Lista | Los repositorios seleccionados. Necesita `enabled_repositories: selected` |
| `self_hosted_runners.enabled_repositories` | `all`, `none`, `selected` | Qué repositorios pueden tener sus propios runners |
| `self_hosted_runners.repositories` | Lista | Los repositorios seleccionados. Necesita `self_hosted_runners.enabled_repositories: selected` |

Escribe los nombres de repositorio sin su propietario. Todas las listas de repositorios de esta página son
**completas**: un repositorio que no figure en ellas pierde el acceso. Un nombre que no coincide con ningún
repositorio bloquea el cambio, así que un error de escritura nunca acorta una lista.

Una lista encuentra un repositorio por el nombre que tiene ahora. Si la misma ejecución cambia el nombre de un repositorio,
usa el nombre nuevo después de aplicar el cambio de nombre.

<a id="what-may-run"></a>
## Qué se puede ejecutar

`allowed_actions`, `selected_actions`, `sha_pinning_required` y `workflow_permissions`
tienen los mismos valores que [en un repositorio](actions.md#what-may-run).

`fork_pull_requests` y `retention_days` también. Aquí `fork_pull_requests.private`
se aplica a todos los repositorios privados de la organización.

<a id="openid-connect-subject"></a>
## Sujeto de OpenID Connect

| Campo | Valor | Significado |
| --- | --- | --- |
| `oidc_subject.claims` | Lista ordenada | Claims que forman el sujeto, para los repositorios que no definen el suyo |
| `oidc_subject.immutable` | Booleano | Identifica los repositorios con números que sobreviven a un cambio de nombre |
| `oidc_subject.properties` | Lista | Propiedades personalizadas que se añaden al token |

`properties` es completa. Una propiedad que haya añadido una empresa se queda, porque una
organización no puede quitarla. Una propiedad definida por la misma política se crea primero.

> [!WARNING]
> **Cambia primero el proveedor**
>
> Un sujeto nuevo deja de coincidir con las reglas de confianza escritas para el antiguo. Los workflows
> que inician sesión en un proveedor en la nube fallan hasta que sus reglas acepten el sujeto nuevo.

<a id="runner-groups"></a>
## Grupos de runners

```yaml
organization:
  actions:
    runner_groups:
      Deployment:
        visibility: selected
        repositories: [example-service]
        allows_public_repositories: false
        workflows:
          - example-org/example-service/.github/workflows/deploy.yml@refs/heads/main
      Old group: { mode: absent }
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `visibility` | `all`, `private`, `selected` | Qué repositorios pueden usar el grupo |
| `repositories` | Lista | Los repositorios seleccionados. Necesita `visibility: selected` |
| `allows_public_repositories` | Booleano | Permite que lo usen repositorios públicos |
| `workflows` | Lista | Los únicos workflows que pueden usarlo. Una lista vacía levanta la restricción |
| `mode` | `present`, `absent` | `absent` elimina el grupo |

Octoform no toca los grupos que no nombras. No cambia el nombre de un grupo, ni
añade ni quita runners. El grupo predeterminado y los heredados de una empresa
no se pueden eliminar.

No todos los planes de GitHub tienen grupos de runners personalizados. Cuando GitHub rechaza uno por ese motivo,
el cambio se notifica como bloqueado.

## Variables

```yaml
organization:
  actions:
    variables:
      REGION:
        value: eu-west-1
        visibility: selected
        repositories: [example-service]
      NODE_VERSION: { value: '24', visibility: all }
      OLD_NAME: { mode: absent }
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `value` | Texto | El valor. Entrecomilla los números |
| `visibility` | `all`, `private`, `selected` | Qué repositorios la reciben |
| `repositories` | Lista | Los repositorios seleccionados. Necesaria con `visibility: selected` |
| `mode` | `present`, `absent` | `absent` elimina la variable |

Una variable nueva necesita `value` y `visibility`. Para cambiar solo el valor de una variable que
ya existe basta la forma corta: `REGION: eu-west-1`.

> [!CAUTION]
> **Las variables no son secretos**
>
> Los planes, los registros y los planes guardados muestran sus valores. Pon una credencial en un
> [secreto](secrets.md).

<a id="secrets"></a>
## Secretos

`organization.actions.secrets` contiene los secretos de la organización, con los repositorios
que pueden usar cada uno. Consulta
[secretos de una organización](secrets.md#secrets-of-an-organization).

> [!NOTE]
> **Disponible desde 0.7.0**
>

<a id="risk"></a>
## Riesgo

`retention_days` y cambiar solo el valor de una variable son cambios corrientes. Estos son
destructivos y necesitan la autorización correspondiente para aplicarse:

- eliminar un grupo de runners, una variable o un secreto
- levantar la restricción de workflows de un grupo de runners

Todo lo demás es sensible, porque decide qué código se ejecuta y con qué acceso.

<a id="settings-fixed-by-an-enterprise"></a>
## Ajustes fijados por una empresa

Una empresa puede fijar algunos de estos ajustes. GitHub solo lo dice cuando rechaza el
cambio. Octoform notifica entonces ese cambio como bloqueado y continúa con los demás.

<a id="permissions"></a>
## Permisos

| Para gestionar | Permiso de organización del token |
| --- | --- |
| Todo salvo los tres siguientes | Administration |
| Grupos de runners | Self-hosted runners |
| Variables | Variables |
| Secretos | Secrets |

Un token clásico necesita `admin:org`.
