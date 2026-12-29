---
title: Ajustes de seguridad de la organización
description: Gestiona las configuraciones de seguridad del código, las versiones inmutables y los patrones de protección de push de toda una organización con Octoform.
---

`organization.security` establece cómo usa toda la organización las funciones de seguridad de GitHub. El
[bloque de repositorio](security-settings.md) las establece para un repositorio.

> [!NOTE]
> **Disponible desde 0.7.0**
>
> Una cuenta personal no tiene ajustes de organización, así que en ella se bloquea el bloque entero.

<a id="security-configurations"></a>
## Configuraciones de seguridad

Una configuración de seguridad es un conjunto de ajustes de seguridad con nombre que GitHub aplica a los
repositorios asociados a ella.

```yaml
organization:
  security:
    configurations:
      - name: Baseline
        description: What every repository has
        settings:
          dependabot_alerts: enabled
          dependabot_security_updates: enabled
          private_vulnerability_reporting: enabled
        enforcement: enforced
        default_for: all
        repositories: [example-service, example-library]
      - name: Old baseline
        mode: absent
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `name` | Texto | Qué configuración es. Las mayúsculas no importan |
| `rename_from` | Lista | Nombres anteriores. Una configuración que se encuentre con uno de ellos cambia de nombre |
| `description` | Texto | Para qué sirve |
| `settings` | Mapa | Los ajustes que contiene, descritos más abajo |
| `enforcement` | `enforced`, `unenforced` | Si se impide que el propietario de un repositorio los cambie |
| `default_for` | `all`, `none`, `public`, `private_and_internal` | Qué repositorios nuevos la reciben. `none` lo quita |
| `repositories` | Lista | Los repositorios asociados a ella. La lista es completa |
| `mode` | `present`, `absent` | `absent` la elimina, y no admite más clave que `name` |

Octoform cambia solo las claves que escribes, y no toca las configuraciones que no nombras.
Cuando crea una, GitHub da sus propios valores predeterminados a los ajustes que has omitido.

<a id="settings"></a>
### Ajustes

Cada ajuste tiene el nombre propio de GitHub, y el valor `enabled`, `disabled` o `not_set`.
`not_set` deja lo que tenga cada repositorio.

| Área | Ajustes |
| --- | --- |
| Dependencias | `dependency_graph`, `dependency_graph_autosubmit_action` |
| Dependabot | `dependabot_alerts`, `dependabot_security_updates`, `dependabot_reachability`, `dependabot_delegated_alert_dismissal` |
| Análisis de código | `code_scanning_default_setup`, `code_scanning_delegated_alert_dismissal` |
| Análisis de secretos | `secret_scanning`, `secret_scanning_push_protection`, `secret_scanning_delegated_bypass`, `secret_scanning_validity_checks`, `secret_scanning_non_provider_patterns`, `secret_scanning_generic_secrets`, `secret_scanning_generic_secrets_push_protection`, `secret_scanning_delegated_alert_dismissal`, `secret_scanning_extended_metadata` |
| Notificaciones | `private_vulnerability_reporting` |
| Productos de pago | `code_security`, `secret_protection`, `advanced_security` |

`advanced_security` admite `enabled`, `disabled`, `code_security` o `secret_protection`.

El grafo de dependencias de GitHub se activa y desactiva mediante una configuración de seguridad de la
organización, con `organization.security.configurations[].settings.dependency_graph`.

Otros tres contienen opciones:

| Ajuste | Opciones |
| --- | --- |
| `dependency_graph_autosubmit_action_options` | `labeled_runners` |
| `code_scanning_options` | `allow_advanced` |
| `code_scanning_default_setup_options` | `runner_type`: `standard`, `labeled` o `not_set`, y `runner_label` |

GitHub ofrece `code_security` y `secret_protection` solo a las organizaciones que compran los dos
productos por separado. En cualquier otra, un cambio en ellos se bloquea.

GitHub también rechaza algunos ajustes de análisis de código y de secretos mientras `advanced_security`
está desactivado, incluso con el valor `not_set`. El cambio falla entonces con la explicación de GitHub.

<a id="attached-repositories"></a>
### Repositorios asociados

Un repositorio tiene como máximo una configuración. Asociarlo a otra sustituye la que tenía, y
el plan lo avisa con [`security-configuration.moves`](../reference/codes.md). El mismo
repositorio en dos configuraciones declaradas es un error, y también lo son dos predeterminadas para la misma clase
de repositorio.

Un repositorio que quites de la lista se desasocia. Conserva los ajustes que tenía, pero ya
nada los impone. Lo mismo les ocurre a todos cuando se elimina la configuración.

GitHub asocia los repositorios en segundo plano, y Octoform no lo espera. Cuando faltan las
licencias de un producto de pago, GitHub activa solo las funciones gratuitas.

<a id="configurations-of-github-and-of-the-enterprise"></a>
### Configuraciones de GitHub y de la empresa

Una configuración que proporciona GitHub, como `GitHub recommended`, se puede poner como predeterminada y
tener repositorios asociados, pero sus ajustes no se pueden cambiar y no se puede eliminar. Una configuración que pertenece a la empresa no
se puede cambiar en absoluto.

<a id="ai-scans"></a>
## Análisis con IA

```yaml
organization:
  security:
    ai_scan:
      pull_requests: true
      repository: true
```

> [!NOTE]
> **Disponible desde 1.4.0**
>

| Campo | Qué permite |
| --- | --- |
| `pull_requests` | El análisis con IA de las pull requests |
| `repository` | El análisis con IA de repositorios enteros |

Los repositorios heredan el ajuste. Desactivado, no pueden activar el análisis; activado, cada uno puede
seguir excluyéndose. Una ejecución aplica la organización antes que sus repositorios. Cada repositorio fija sus
[análisis con IA](security-settings.md#ai-scans), incluido el programado.

Donde GitHub responde 403 o 404, un análisis declarado `true` se bloquea con `unsupported.plan`, y uno
declarado `false` se acepta tal cual.

<a id="immutable-releases"></a>
## Versiones inmutables

```yaml
organization:
  security:
    immutable_releases:
      enforced_repositories: selected
      repositories: [example-service]
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `enforced_repositories` | `all`, `none`, `selected` | Dónde una versión publicada ya no puede cambiar |
| `repositories` | Lista | Los repositorios seleccionados. Necesita `enforced_repositories: selected`. La lista es completa |

Un repositorio incluido en la política no puede desactivar
[su propio ajuste](security-settings.md#security).

<a id="patterns-of-push-protection"></a>
## Patrones de la protección de push

```yaml
organization:
  security:
    push_protection_patterns:
      example_service_token: enabled
      example_noisy_token: disabled
```

Cada clave es el tipo de token que GitHub da a un patrón de secreto, y el valor indica si la protección
de push lo bloquea: `enabled`, `disabled` o `not-set`, que vuelve al valor predeterminado de GitHub. Un
patrón que haya definido la propia organización solo admite los dos primeros.

Octoform no crea patrones. Un nombre que GitHub no liste bloquea el cambio. Si alguien
edita los patrones mientras una ejecución los está escribiendo, el cambio se bloquea y la siguiente ejecución lo vuelve
a planificar.

No todas las organizaciones tienen esta función. Donde GitHub no la ofrece, el cambio se bloquea.

<a id="risk"></a>
## Riesgo

| Cambio | Riesgo |
| --- | --- |
| Activar un producto de pago | `cost` |
| Eliminar una configuración | `destructive` |
| Todo lo demás | `sensitive` |

Aplicar un cambio `cost` necesita la misma autorización que uno destructivo.

<a id="permissions"></a>
## Permisos

El token necesita Administration en la organización, y Metadata para leer los repositorios que
nombras. Un token clásico necesita `admin:org`.
