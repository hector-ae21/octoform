---
title: Límite de pull requests
description: Limita cuántos pull requests puede tener abiertos una persona en un repositorio o en una organización con Octoform.
---

El límite restringe cuántos pull requests puede tener abiertos a la vez una misma persona.

> [!NOTE]
> **Disponible desde 0.8.0**
>

> [!WARNING]
> **Los ajustes de organización no se han probado en el GitHub real**
>
> Los de un repositorio sí. Los de una organización siguen la API documentada de GitHub.

## `interactions.pull_request_cap`

**Forma:** mapa opcional dentro de cualquier capa de la política.

```yaml
repos:
  example-library:
    interactions:
      pull_request_cap:
        enabled: true
        max_open: 5
        include_drafts: true
        bypass: [example-contributor]
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `enabled` | Booleano | Si el límite se aplica |
| `max_open` | Número entero del 1 al 1000 | Cuántos puede haber abiertos a la vez |
| `include_drafts` | Booleano | Si los borradores cuentan |
| `bypass` | Lista de nombres de usuario, como máximo 100 | Personas a las que no se aplica el límite |

Solo se comparan las claves que escribes. `bypass` es completa: a quien esté en la lista de GitHub y no en
la tuya se le quita de ella. Una lista vacía quita a todo el mundo.

Puedes establecer `max_open` con el límite desactivado. El plan avisa de que todavía no limita nada.

## `organization.interactions.pull_request_cap`

```yaml
organization:
  interactions:
    pull_request_cap:
      enabled: true
      max_open: 10
```

Admite `enabled`, `max_open` e `include_drafts`. El número es el total que una persona puede tener
abiertos entre todos los repositorios públicos de la organización, incluidos los que la configuración excluye.
Una cuenta personal no tiene ninguno, y en ella los cambios se bloquean.

<a id="risk"></a>
## Riesgo

Un cambio que deja pasar más es `sensitive`: desactivar el límite, subir `max_open`, dejar los borradores
fuera de la cuenta o añadir a alguien a `bypass`. El resto son cambios corrientes.

<a id="permissions"></a>
## Permisos

El token necesita Administration (write), en el repositorio o en la organización, también para planificar. Un
token clásico necesita `repo`, y `admin:org` para la organización. Donde GitHub no ofrece el
límite, los cambios se bloquean.

Para limitar quién puede participar en un repositorio público durante unos días, usa
[`ops interactions`](../commands/ops.md#ops-interactions).
