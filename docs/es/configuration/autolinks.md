---
title: Referencias automáticas
description: Convierte referencias como TICKET-123 en enlaces a otro sistema con Octoform.
nav: Autolinks
---

Una referencia automática (autolink) convierte una referencia escrita en una issue, un pull request o un commit, como `TICKET-123`,
en un enlace a otro sistema.

> [!NOTE]
> **Disponible desde 0.7.0**
>

<a id="autolinks_1"></a>
## `autolinks`

**Forma:** lista opcional dentro de cualquier capa de la política.

```yaml
defaults:
  autolinks:
    - prefix: TICKET-
      url: https://tickets.example.com/browse/TICKET-<num>
      alphanumeric: false
    - prefix: OLD-
      mode: absent
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `prefix` | Texto | Aquello por lo que empieza la referencia. Identifica la referencia automática. Obligatorio |
| `url` | URL `https` o `http` | Adónde enlaza. `<num>` se sustituye por el resto de la referencia |
| `alphanumeric` | Booleano | `true` admite letras, dígitos y `-` después del prefijo; `false`, solo dígitos |
| `mode` | `absent` | Elimina la referencia automática. Solo lleva `prefix` |

Sin `alphanumeric`, una referencia automática nueva admite letras, y una que ya existe conserva lo que tiene.

GitHub no distingue mayúsculas de minúsculas en los prefijos, y rechaza uno que sea el comienzo de otro, como `TICKET-` y
`TICKET-A`. Octoform rechaza ese par al cargar la configuración.

Octoform no toca las referencias automáticas que no nombras.

<a id="how-a-change-is-made"></a>
## Cómo se hace un cambio

GitHub no puede modificar una referencia automática. Octoform la elimina y la vuelve a crear. Si GitHub rechaza
la nueva, Octoform restaura la anterior e informa de que el cambio ha fallado.

<a id="risk"></a>
## Riesgo

Añadir o cambiar una referencia automática es un cambio corriente. Eliminarla es destructivo.

<a id="permissions"></a>
## Permisos

El token necesita Administration en el repositorio: lectura para planificar, escritura para aplicar. Un token clásico
necesita `repo`.
