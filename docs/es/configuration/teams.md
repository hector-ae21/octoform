---
title: Equipos y miembros
description: Declara los equipos de una organización, su anidamiento y quién está en cada uno, con las dos salvaguardas que impiden que una lista autoritativa vacíe un equipo.
nav: Equipos y membresía
---

```yaml title="octoform.yml"
owner: example-org

organization:
  teams:
    platform:
      name: Platform
      description: Owns the shared build and release tooling
      privacy: closed
    platform-on-call:
      name: Platform on-call
      parent: platform
      privacy: closed
      notifications: false
      membership:
        maintainers: [example-lead]
        members: [example-dev-a, example-dev-b]
```

**Forma:** un mapa bajo `organization.teams`, indexado por el slug con el que GitHub identifica
cada equipo. Cada valor es un objeto de equipo, o `null` para dejar de gestionarlo.

Es un mapa y no una lista porque a un equipo se le referencia por su slug desde
otros sitios (un hijo nombra así a su padre), y una lista haría que la
referencia apuntara a una posición en lugar de a un nombre.

<a id="the-slug-is-the-key"></a>
## El slug es la clave

La clave es el slug. `name` es como se llama el equipo. GitHub genera el slug
a partir del nombre: `Platform Tools` se convierte en `platform-tools`. Así que un nombre tiene que llevar
al slug bajo el que está declarado. Cuando no lo hace, el plan bloquea el equipo y
dice qué clave usar.

> [!NOTE]
> **Cambiado en 1.0.1**
>
> Un equipo así se volvía a crear, o a renombrar, en cada ejecución.

| Campo | Tipo | Significado |
| --- | --- | --- |
| `name` | cadena | Nombre visible. Por defecto, el slug bajo el que se declara. |
| `description` | cadena | |
| `privacy` | `secret` o `closed` | `secret` solo es visible para sus propios miembros y los propietarios; `closed` es visible para toda la organización. |
| `notifications` | booleano | Si se notifica a los miembros cuando se menciona al equipo. |
| `parent` | slug | El equipo bajo el que está este. Una cadena vacía lo devuelve al nivel superior. |
| `membership` | objeto | [Quién está en él](#membership). |
| `rename_from` | lista de cadenas | Slugs que este equipo puede tener ahora. |
| `mode` | `present` o `absent` | Por defecto `present`. |

Declarar solo el slug basta para crear un equipo: todo lo demás tiene un
valor predeterminado, y el nombre visible es por defecto el slug, sin obligar al fichero a
repetirlo.

### `rename_from`

Sin él, un equipo renombrado se lee como ausente y al volver a crearlo quedarían
dos. Funciona igual que en las [etiquetas e hitos](collections.md): la
lista nombra los slugs que el equipo puede tener ahora.

```yaml
organization:
  teams:
    platform:
      name: Platform
      rename_from: [infra, infrastructure]
```

<a id="nesting"></a>
### Anidamiento

Un equipo hijo nombra a su padre por el slug. Al planificar se rechazan tres formas,
cada una con su motivo:

- **Un padre que ni está declarado ni es un equipo existente.** No hay dónde
  poner al hijo.
- **Un padre declarado con `mode: absent`.** El hijo no tendría dónde estar.
- **Padres que dan la vuelta hasta el propio equipo.** El plan nombra el ciclo
  (`a under b under a`) en lugar de esperar a que un equipo exista antes de
  crearlo.

GitHub impone dos restricciones de privacidad que se comprueban del mismo modo: un equipo
con padre no puede ser secreto, y tampoco un equipo que tenga hijos.

Los slugs coinciden sin distinguir mayúsculas, y es inofensivo conservar `rename_from` tras el cambio de nombre:
en cuanto un equipo responde al slug declarado, es el que se usa.

<a id="creation-order-is-derived-not-written"></a>
### El orden de creación se deduce, no se escribe

Un hijo cuyo padre también está creando esta ejecución espera a ese padre. La espera
queda registrada en el propio cambio, de lo que se siguen dos cosas:

- El padre se intenta primero, sea cual sea el orden del fichero.
- Un hijo cuyo padre **no se ha podido** crear se bloquea en lugar de enviarse a colgar
  de un equipo que no existe.

Un equipo que ya existe espera del mismo modo cuando se mueve bajo un padre
que crea esta ejecución. A un padre que ya existe no hay que esperarlo. Consulta
[reconciliación del propietario](../architecture/behavior/owner-reconciliation.md) para ver
el grafo del que sale esto.

<a id="membership"></a>
## Pertenencia

```yaml
membership:
  maintainers: [example-lead]
  members: [example-dev-a, example-dev-b]
  authoritative: false
```

| Campo | Tipo | Significado |
| --- | --- | --- |
| `maintainers` | lista de cadenas | Nombres de usuario de quienes administran el equipo |
| `members` | lista de cadenas | Nombres de usuario de quienes pertenecen a él sin administrarlo |
| `authoritative` | booleano | Quita a quien las listas no nombren. Desactivado salvo que se pida. |

Un nombre de usuario en las dos listas es una contradicción del fichero, y el plan lo dice
en lugar de quedarse con el que venga el último.

GitHub presenta a un propietario de la organización como mantenedor de todos los equipos en los que está. Por eso un propietario
declarado en `members` no planifica ningún cambio.

Ascender a alguien a `maintainer` se notifica como `sensitive`. Añadir un
miembro corriente es `normal`.

Los nombres de usuario coinciden sin distinguir mayúsculas. En `0.5.0`, un miembro escrito `Example-Dev` que en
GitHub es `example-dev` se planificaba como un alta y una baja.

<a id="naming-somebody-who-is-not-in-the-organization"></a>
### Nombrar a alguien que no está en la organización

Añadir a una persona que no es miembro de la organización le envía una
invitación a ella por correo. Nada en la línea del plan dice que no es
miembro. Ejecuta antes [`inspect members`](../commands/members.md#inspect-members):
enumera las personas que nombra el fichero y que no están en ninguna parte de la organización.

<a id="a-pending-invitation-counts-as-somebody-already-asked"></a>
### Una invitación pendiente cuenta como alguien a quien ya se ha preguntado

La pertenencia a equipos se lee incluyendo las invitaciones sin responder.
Sin eso, cada ejecución vería que falta la misma persona y enviaría otra vez la misma
invitación.

El plan muestra la diferencia:

```text
    organization.membership.platform-on-call.example-dev-b: member (invited) -> maintainer
```

<a id="authoritative-and-its-two-guards"></a>
### `authoritative` y sus dos salvaguardas

Por defecto, la pertenencia es aditiva: a nadie se le quita por no aparecer en un
fichero, por la misma razón por la que en todas partes la ausencia significa «sin gestionar». Borrar una
línea de un fichero de configuración no debería quitar el acceso a alguien sin hacer ruido.

`authoritative: true` pide el otro comportamiento, con dos salvaguardas:

- **Las listas no nombran a nadie.** La pertenencia se bloquea y no se quita a nadie.
  Una pertenencia autoritativa que no nombra a nadie vaciaría el equipo, que es lo que
  parece una plantilla rellenada a medias, y nunca lo que alguien quiere decir al dejar una
  sección en blanco. Nombra quién debe estar en el equipo, o quita `authoritative`.
- **Las listas no nombran la cuenta con la que está autenticada la ejecución.** Se bloquea todo
  cambio en la pertenencia de ese equipo, esté o no la cuenta en
  el equipo hoy. Quitarla puede ser el último cambio que la cuenta pueda
  hacer en el equipo. Añade la cuenta a una de las listas para aplicar el resto.

Una pertenencia bloqueada aparece bajo *not applied* con el motivo, y la ejecución
termina con `4`:

```text
1 not applied:

  (example-org: the organization itself)
    organization.membership.platform-on-call: (unset) -> nobody  [skipped: an authoritative membership that names nobody would empty the team, which is not something a blank section should say]
```

> [!NOTE]
> **Cambiado en 0.5.2**
>
> `0.5.1` ignoraba una pertenencia autoritativa que no nombraba a nadie. El plan no tenía
> ninguna línea para ella, y la ejecución podía terminar con `0`.

También se bloquea degradar esa cuenta de mantenedor a miembro.

La cuenta de bot de una [GitHub App](../getting-started/authentication.md#tokens-of-a-github-app)
no puede estar en un equipo, así que estas salvaguardas no se le aplican y las listas no tienen que nombrarla.

Nada de esto viene de GitHub. Son decisiones tomadas aquí, porque GitHub
hace todo ello sin protestar.

<a id="removal-is-destructive"></a>
### Quitar es destructivo

Sacar a alguien de un equipo lo saca de todos los repositorios a los que
llegaba ese equipo: el equipo era la razón por la que podía llegar a cualquiera de ellos. La retirada se
notifica como `destructive`, y retira tanto una invitación pendiente como una
pertenencia activa.

<a id="deleting-a-team"></a>
## Eliminar un equipo

```yaml
organization:
  teams:
    legacy-reviewers:
      mode: absent
```

GitHub elimina los equipos hijos junto con el padre. Así que `mode: absent` en un
equipo cuyos hijos declara la configuración que deben existir es un fichero que pide
dos cosas contradictorias, y se rechaza en lugar de resolverse: el plan
nombra los hijos que se irían con él.

Los equipos hijos que la configuración no declara también se van con él. El plan avisa y
los nombra:

```text
GitHub deletes its child teams with it: example-team-a, example-team-b
```

Eliminar un equipo es `destructive` y no se puede recuperar: el equipo, sus
hijos y todas las concesiones de repositorio que llevaban desaparecen. Volver a crear un equipo
con el mismo slug crea un equipo vacío.

<a id="what-is-not-here"></a>
## Qué no está aquí

Los equipos conceden acceso a repositorios desde el lado del *repositorio*, en
[`access.teams`](access.md). Una concesión, un solo sitio donde leerla: dos sitios para
declararla serían dos sitios para que se contradijeran.

La pertenencia a la *organización* es otra cosa distinta.
[Tiene sus propios comandos](../commands/members.md) en lugar de una declaración.
Añadir a un externo a un equipo lo invita, pero sacar a alguien de un equipo nunca
lo saca de la organización.

<a id="recovery"></a>
## Recuperación

- Los campos de un equipo: declara los valores anteriores. El endpoint de actualización aplica parches, así que
  solo se envía lo que indica el fichero, y un campo que el fichero deja de mencionar conserva lo que
  tuviera.
- Un miembro retirado: vuelve a añadirlo a la lista y ejecuta de nuevo. Se le vuelve a añadir,
  o a invitar si nunca había aceptado.
- Un equipo eliminado: no se puede recuperar. Consulta
  [incidentes y recuperación](../security/incidents-and-recovery.md).
