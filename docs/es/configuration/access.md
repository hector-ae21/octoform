---
title: Acceso al repositorio
description: Concede a colaboradores y equipos acceso a un repositorio, con la revocación declarada en lugar de deducida de una línea borrada.
nav: Acceso a los repositorios
---

```yaml title="octoform.yml"
owner: example-org

defaults:
  access:
    teams:
      platform: maintain
      security: read

repos:
  example-service:
    access:
      users:
        example-contractor: write
      teams:
        payments: admin
```

**Forma:** un objeto `access` opcional en cualquier capa de la política, que contiene dos mapas.

| Clave | Indexada por | Valor |
| --- | --- | --- |
| `access.users` | Nombre de usuario de GitHub | Un nivel de permiso |
| `access.teams` | Slug del equipo | Un nivel de permiso |

Los dos mapas se fusionan clave a clave entre las capas de precedencia, de modo que una capa más específica añade
concesiones en lugar de sustituir el conjunto. El `example-service` de arriba acaba con cuatro
concesiones. Para dejar de gestionar una heredada, pon esa entrada a `null`.

> [!WARNING]
> **Corregido en 0.5.1**
>
> `0.5.0` sustituía en cambio las concesiones heredadas. En el ejemplo,
> `example-service` habría perdido `platform` y `security` de su política,
> así que pueden aparecer en el primer plan tras la actualización.

Los nombres de usuario y los slugs de equipo coinciden sin distinguir mayúsculas. Dos grafías del mismo en el
mismo mapa son un error.

<a id="levels"></a>
## Niveles

| Nivel | |
| --- | --- |
| `read` | |
| `triage` | |
| `write` | |
| `maintain` | |
| `admin` | |
| `none` | La palabra de Octoform para revocar la concesión |
| Cualquier otra cadena | Un rol de repositorio personalizado, concedido por su nombre |

GitHub tiene tres vocabularios para los mismos cinco niveles (los endpoints de concesión
admiten `pull` y `push`, las invitaciones admiten `read` y `write`, y un colaborador
se lee como `role_name`). La política escribe una sola grafía y Octoform envía
la que cada endpoint quiere, de modo que una concesión no se interpreta como desviación en la siguiente
ejecución.

Un repositorio personal concede a los colaboradores acceso de escritura y nada más. Cualquier
otro nivel en una cuenta personal se bloquea con ese motivo.

<a id="revocation-is-a-word-not-a-deletion"></a>
## La revocación es una palabra, no un borrado

Borrar una línea de un fichero de configuración nunca quita el acceso. La ausencia significa
sin gestionar, aquí como en todas partes.

```yaml
access:
  users:
    example-former-contractor: none
```

`none` es la instrucción. Se notifica como `destructive`, porque la persona
pierde el repositorio.

Hay un cambio que se rechaza: quitar o rebajar el acceso `admin` de la cuenta
con la que Octoform está autenticado. Eso dejaría la ejecución fuera del repositorio que
está gobernando en ese momento. Cuando el token no indica a qué cuenta
pertenece, no se quita ni se rebaja el acceso `admin` de nadie.

> [!NOTE]
> **Cambiado en 0.5.1**
>
> `0.5.0` bloqueaba la retirada de ese acceso pero no su rebaja, y comparaba el
> nombre de usuario de forma exacta.

<a id="pending-invitations-are-read"></a>
## Las invitaciones pendientes se leen

Una concesión a alguien que todavía no es colaborador produce una invitación, y
una invitación queda sin respuesta hasta que la persona la acepta.

Octoform lee esas invitaciones. Tratar una como «sin acceso» haría que cada
ejecución enviara otra vez la misma invitación, y el plan nunca convergería en un
repositorio cuyo invitado simplemente no ha contestado.

```text
    access.users.example-contractor: invited as read -> write
```

Una invitación que ya ofrece el nivel correcto no produce ningún cambio. Una que ofrece
el nivel equivocado se modifica en lugar de reenviarse, salvo que pase a un rol personalizado, que las
invitaciones no pueden llevar. Ese caso se bloquea indicando el motivo: hay que
responder a la invitación o retirarla antes de poder conceder un rol personalizado.

Una invitación caducada no ofrece nada. El plan la muestra, y `apply` la elimina
y envía una nueva.

<a id="team-grants-live-here"></a>
## Las concesiones a equipos van aquí

El acceso de un equipo a un *repositorio* se declara desde el lado del repositorio, incluso
cuando el propio equipo se declara en
[`organization.teams`](teams.md). Una concesión, un solo sitio donde leerla.

Dos sitios para declarar una misma concesión serían dos sitios para que se
contradijeran, así que deliberadamente no existe una forma de escribir lo mismo
desde el lado del equipo.

<a id="access-that-does-not-come-from-the-repository"></a>
### Acceso que no viene del repositorio

Un equipo también puede llegar a un repositorio a través de un rol de organización como `all_repo_read`, o
a través de la empresa. GitHub lista ese equipo junto con los demás, pero el repositorio no puede quitarle
ese acceso.

Desde `0.6.0` se bloquea un cambio que lo quitaría o lo rebajaría, y el motivo dice de dónde
viene el acceso. Cambia en su lugar el [rol de organización](roles.md). Conceder un nivel superior en
el repositorio funciona como siempre.

Un equipo hijo tiene al menos el acceso de su padre. GitHub muestra solo el más alto de los dos
niveles, así que una concesión inferior del propio hijo no se ve en un plan.

En un repositorio personal no hay equipos, y una declaración `access.teams`
en uno es un cambio bloqueado.

<a id="risk"></a>
## Riesgo

Todo cambio de `access` es `sensitive`, y una revocación es `destructive`.
Conceder `read` a alguien y quitarle su `admin` son el mismo ajuste;
lo que cambia es en qué dirección va el cambio.

El plan notifica la operación como `attach` si es una concesión y `detach` si es una
revocación, en lugar de como creación o actualización: la persona y el equipo existen
en cualquier caso, y lo que cambia es si están vinculados a este repositorio.

<a id="observation-and-blocking"></a>
## Observación y bloqueo

- Los colaboradores y las invitaciones que no se han podido leer bloquean, en lugar de
  conceder acceso sobre un estado que nadie ha visto.
- Los equipos cuyo acceso no se ha podido leer bloquean del mismo modo, y también un nivel
  que GitHub haya devuelto en una forma que Octoform no reconoce.
- Un repositorio archivado no recibe cambios de acceso, como cualquier otro cambio.

<a id="recovery"></a>
## Recuperación

Declara el nivel anterior y vuelve a ejecutar. Un colaborador revocado tiene que aceptar
una nueva invitación; a un equipo revocado se le vuelve a conceder el acceso al instante.

El acceso quitado mediante `none` es recuperable en el sentido de que la concesión se puede
volver a emitir. Lo que no se recupera es nada de lo que la persona haya hecho con él
entretanto, ni lo que se haya llevado por delante la eliminación de un *equipo*: consulta
[equipos](teams.md#deleting-a-team).
