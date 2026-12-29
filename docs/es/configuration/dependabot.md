---
title: Acceso de Dependabot
description: Da a Dependabot los secretos y los repositorios que necesita para sus actualizaciones, con Octoform.
---

Dependabot no ve los secretos de Actions. Tiene los suyos propios y, en una organización, además
necesita permiso para leer los repositorios privados de los que dependen otros.

> [!NOTE]
> **Disponible desde 0.7.0**
>

Para activar las alertas y las actualizaciones de seguridad, usa los
[ajustes de seguridad](security-settings.md). Qué actualiza Dependabot, y cuándo, está en el
`.github/dependabot.yml` de cada repositorio.

## `dependabot`

**Forma:** objeto opcional dentro de cualquier capa de la política.

```yaml
repos:
  example-service:
    dependabot:
      secrets:
        REGISTRY_TOKEN: { from_env: OCTOFORM_SECRET_REGISTRY }
```

Las entradas tienen la forma que tiene todo [secreto](secrets.md).

## `organization.dependabot`

**Forma:** objeto opcional dentro de `organization`.

```yaml
organization:
  dependabot:
    default_level: public
    repositories: [example-library]
    secrets:
      REGISTRY_TOKEN:
        from_env: OCTOFORM_SECRET_REGISTRY
        visibility: private
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `default_level` | `public`, `internal` | Qué repositorios puede leer Dependabot sin que estén en la lista |
| `repositories` | Lista | Los demás repositorios privados o internos que puede leer |
| `secrets` | Mapa | [Secretos de la organización](secrets.md#secrets-of-an-organization) para Dependabot |

`repositories` es completa: un repositorio que no figure en la lista pierde el acceso, y una actualización
que lo necesite puede fallar. Un nombre que no coincide con ningún repositorio bloquea el cambio, y también lo hace un repositorio
público: Dependabot ya puede leerlo y GitHub no lo mantiene en la lista. Omite la clave
para conservar la lista guardada.

GitHub no ofrece ninguna forma de quitar `default_level` una vez fijado. Solo puedes cambiarlo por el
otro valor.

Una cuenta personal no tiene ajustes de organización, así que en ella se bloquea el bloque entero.

<a id="risk"></a>
## Riesgo

Cambiar el acceso o establecer un secreto es `sensitive`. Eliminar un secreto es `destructive`.

<a id="permissions"></a>
## Permisos

| Para gestionar | Permiso del token |
| --- | --- |
| `dependabot.secrets` | Dependabot secrets, en el repositorio |
| `organization.dependabot.secrets` | Dependabot secrets, en la organización |
| `default_level`, `repositories` | Administration, en la organización |

Un token clásico necesita `repo` para un repositorio y `admin:org` para la organización.
