---
title: Claves de despliegue
description: Añade, cambia y elimina las claves de despliegue SSH de un repositorio con Octoform.
---

Una clave de despliegue es una clave SSH que da a una máquina acceso a un repositorio. Octoform gestiona la
mitad pública. La mitad privada se queda en la máquina que la usa.

> [!NOTE]
> **Disponible desde 0.7.0**
>

## `deploy_keys`

**Forma:** lista opcional dentro de una entrada de repositorio.

```yaml
repos:
  example-service:
    deploy_keys:
      - title: Build server
        key: ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4f
        read_only: true
```

| Campo | Valor | Significado |
| --- | --- | --- |
| `key` | Texto | Una línea de clave pública SSH. Identifica la entrada. Obligatorio |
| `title` | Texto | Nombre que muestra GitHub. Obligatorio salvo que `mode` sea `absent` |
| `read_only` | Booleano | `true` cuando se omite. `false` permite a la clave escribir |
| `mode` | `absent` | Elimina la clave. Solo lleva `key` |

Los tipos admitidos son Ed25519, RSA, ECDSA y las dos clases que viven en una llave de seguridad. El
comentario del final de la línea se ignora.

Los planes muestran el título y la huella de la clave, con la misma forma que GitHub:
`deploy_keys.SHA256:…`. Octoform no toca las claves que no nombras.

GitHub admite una clave de despliegue en un solo repositorio. Declárala en la entrada de ese repositorio,
no en `defaults` ni en un tipo, o GitHub la rechazará en el segundo.

Una organización puede desactivar las claves de despliegue en sus repositorios. GitHub solo lo dice cuando rechaza
una, y Octoform notifica el cambio como bloqueado.

> [!CAUTION]
> **Nunca escribas una clave privada**
>
> La configuración se rechaza al cargarse, y el error no repite la clave. Pero el
> fichero ya la contenía: crea un par nuevo y deja de usar el antiguo.

<a id="keys-that-can-write"></a>
## Claves que pueden escribir

Una clave con `read_only: false` puede hacer lo mismo que un miembro de la organización con acceso de administrador, o que
un colaborador en un repositorio personal. El plan muestra un aviso cuando añades una o das
acceso de escritura a una que no lo tenía.

<a id="rotate-a-key"></a>
## Rotar una clave

1. Crea un par nuevo y añade su clave pública como segunda entrada. Aplica.
2. Pasa la máquina a la nueva clave privada.
3. Cambia la entrada antigua a `mode: absent`. Aplica con
   [`--allow-destructive`](../commands/apply.md#destructive-changes).

<a id="how-a-change-is-made"></a>
## Cómo se hace un cambio

GitHub no puede modificar una clave de despliegue. Para cambiar su título o su acceso, Octoform la elimina y la vuelve
a añadir, así que deja de funcionar un momento. Si GitHub rechaza la nueva, Octoform restaura la
anterior e informa de que el cambio ha fallado.

Si la ejecución se interrumpe entre los dos pasos, la clave falta. El siguiente plan la añade.

<a id="risk"></a>
## Riesgo

Añadir o cambiar una clave es `sensitive`. Eliminar una es `destructive`, porque quien la usa
pierde el acceso.

<a id="permissions"></a>
## Permisos

El token necesita Administration en el repositorio: lectura para planificar, escritura para aplicar. Un token clásico
necesita `repo`.
