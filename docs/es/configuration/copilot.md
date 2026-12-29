---
title: Revisión de código de Copilot
description: Establece cómo revisa Copilot los pull requests de un repositorio o de una organización con Octoform.
---

Estos ajustes deciden cómo revisa Copilot los pull requests. No activan la revisión: eso se
hace en GitHub, o con un [conjunto de reglas](ruleset-rules.md).

> [!NOTE]
> **Disponible desde 0.8.0**
>

> [!WARNING]
> **Los ajustes de organización no se han probado en el GitHub real**
>
> Los de un repositorio sí. Los de una organización siguen la API documentada de GitHub.

## `copilot.code_review`

**Forma:** mapa opcional dentro de cualquier capa de la política.

```yaml
defaults:
  copilot:
    code_review:
      effort: inherit
      severity_filter: low
      custom_instructions: true
      mcp: false
      cross_repo_context: false
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `effort` | Un esfuerzo que ofrezca GitHub, o `inherit` | Lo exhaustiva que es la revisión. `inherit` toma el de la organización |
| `severity_filter` | `no_filter`, `low`, `low_and_medium` | Qué comentarios se retienen |
| `custom_instructions` | Booleano | Si la revisión sigue las instrucciones del repositorio |
| `mcp` | Booleano | Si puede usar servidores MCP |
| `cross_repo_context` | Booleano | Si puede leer otros repositorios como contexto |

GitHub decide qué esfuerzos tiene cada repositorio. Un esfuerzo que no ofrezca se bloquea, y el
motivo enumera los que puedes usar.

## `organization.copilot.code_review`

```yaml
organization:
  copilot:
    code_review:
      default_effort: inherit
      runner:
        type: labeled
        labels: [linux-x64]
        group: reviews
        allow_repository_customization: false
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `default_effort` | Un esfuerzo que ofrezca GitHub, o `inherit` | El esfuerzo de los repositorios que lo heredan |
| `runner.type` | `standard`, `labeled` | Qué máquina ejecuta la revisión |
| `runner.labels` | Lista | Etiquetas de un runner `labeled`. La lista es completa |
| `runner.group` | Texto | Grupo de runners de un runner `labeled` |
| `runner.allow_repository_customization` | Booleano | Si un repositorio puede elegir su propio runner |

Un runner `labeled` necesita `labels` o `group`. GitHub escribe el runner como un todo, así que Octoform
envía tal como están las partes que no declaras. El plan avisa cuando la organización heredaba
su runner del agente de programación de Copilot, porque deja de hacerlo.

Si la empresa gestiona el esfuerzo, el cambio se bloquea.

<a id="risk"></a>
## Riesgo

Activar `mcp` o `cross_repo_context` es `sensitive`, porque la revisión llega más lejos. También lo es
cualquier cambio del runner. El resto son cambios corrientes.

<a id="permissions"></a>
## Permisos

| Para gestionar | Permiso del token |
| --- | --- |
| Un repositorio | Administration, en el repositorio |
| Una organización | Solo un token clásico, con `admin:org` |

GitHub no admite una GitHub App ni un token detallado para los ajustes de una organización.
Con cualquiera de ellos los cambios se bloquean, y el motivo lo dice. Una cuenta personal no tiene
ajustes de organización.
