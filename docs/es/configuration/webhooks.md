---
title: Webhooks
description: Crea, cambia y elimina los webhooks de repositorios y organizaciones con Octoform.
---

Un webhook envía a una URL lo que ocurre en un repositorio o en una organización. Octoform gestiona
los que declaras y no toca los demás.

> [!NOTE]
> **Disponible desde 0.7.0**
>

<a id="webhooks_1"></a>
## `webhooks`

**Forma:** lista opcional dentro de cualquier capa de la política, o dentro de `organization`.

```yaml
repos:
  example-service:
    webhooks:
      - url: https://ci.example.com/github
        events: [push, pull_request]
        content_type: json
        secret: { from_env: OCTOFORM_SECRET_CI_HOOK }
      - url: https://old.example.com/github
        mode: absent
organization:
  webhooks:
    - url: https://audit.example.com/github
      events: ['*']
      content_type: json
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `url` | URL `https` o `http` | Adónde envía GitHub los eventos. Identifica el webhook. Obligatorio |
| `events` | Lista | Los [eventos](https://docs.github.com/en/webhooks/webhook-events-and-payloads) que se envían. `*` significa todos y va solo |
| `active` | Booleano | Si GitHub envía algo |
| `content_type` | `json`, `form` | Formato del cuerpo |
| `insecure_ssl` | Booleano | `true` omite la comprobación del certificado del receptor |
| `secret` | Mapa | [De dónde sale el secreto](#the-secret) |
| `rename_from` | Lista | URL que el webhook puede tener todavía |
| `mode` | `absent` | Elimina el webhook. Solo lleva `url` |

Solo se comparan las claves que escribes. Un webhook nuevo necesita `events`.

Si dos webhooks guardados tienen la misma URL, Octoform no puede saber a cuál te refieres, y bloquea
el cambio. Elimina antes uno de ellos en GitHub.

Para mover un webhook a otra URL y conservar sus ajustes y su secreto, escribe la URL nueva y pon
la antigua en `rename_from`. Octoform escribe primero los eventos y después la URL, así que el nuevo
receptor nunca recibe un evento que hayas quitado. Si el primer paso falla, la URL se mantiene.

> [!CAUTION]
> **La URL no es sitio para una credencial**
>
> Los planes, los registros y los planes guardados muestran la URL. Una que lleve nombre de usuario o contraseña se rechaza.
> Octoform no puede reconocer una dirección que sea una credencial en sí misma, como los webhooks
> entrantes de algunos servicios de chat, o una que lleve un token en la consulta. No declares esas.

<a id="the-secret"></a>
## El secreto

El receptor usa el secreto para comprobar que una entrega viene de GitHub. Se declara como
[cualquier otro secreto](secrets.md): la configuración nombra una variable de entorno que empieza
por `OCTOFORM_SECRET_`.

GitHub dice si un webhook tiene secreto, y nada más sobre él. Octoform establece el que
falta y no toca el que existe. `secret: { mode: absent }` lo elimina.

Para rotarlo, define `updated_since`:

```yaml
secret:
  from_env: OCTOFORM_SECRET_CI_HOOK
  updated_since: 2026-12-24
```

> [!WARNING]
> **Cualquier edición cuenta como actualización**
>
> GitHub guarda una sola fecha para todo el webhook. Si alguien cambia sus eventos después de la fecha
> que escribiste, Octoform da el secreto por rotado. Escribe la hora de la rotación, como
> `2026-12-24T15:30:00Z`, y aplica poco después.

Si falta la variable de una rotación, no se envía ningún cambio de ese webhook. De lo contrario, los
demás cambios moverían la fecha.

<a id="risk"></a>
## Riesgo

Todo cambio es `sensitive`, porque un webhook envía datos del repositorio fuera de GitHub.
Eliminar un webhook o su secreto es `destructive`.

Dos ajustes añaden un aviso al plan: una URL que empiece por `http://`, porque las
entregas se pueden leer por el camino, e `insecure_ssl: true`.

<a id="permissions"></a>
## Permisos

| Para gestionar | Permiso del token |
| --- | --- |
| Webhooks de un repositorio | Webhooks, en el repositorio |
| Webhooks de una organización | Webhooks, en la organización |

La lectura basta para planificar. Un token clásico necesita `repo` para un repositorio y `admin:org_hook`
para una organización. Octoform no comprueba el segundo antes de empezar: sin él, los
cambios se bloquean porque los webhooks no se pueden leer.

Una cuenta personal no tiene webhooks de organización. En ella los cambios se bloquean.
