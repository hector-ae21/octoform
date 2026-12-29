---
title: Roles de organización
description: Concede y revoca roles de organización a usuarios y equipos, y entiende por qué Octoform asigna roles en lugar de definirlos.
---

```yaml title="octoform.yml"
owner: example-org

organization:
  roles:
    Security manager:
      teams: [security]
    All-repository read:
      users: [example-auditor, example-lead]
      authoritative: true
```

**Forma:** un mapa bajo `organization.roles`, indexado por el nombre del rol tal como lo escribe
GitHub. Cada valor indica quién lo tiene, o `null` para dejar de gestionarlo.

| Campo | Tipo | Significado |
| --- | --- | --- |
| `users` | lista de cadenas | Nombres de usuario que tienen el rol directamente |
| `teams` | lista de cadenas | Slugs de los equipos cuyos miembros lo tienen |
| `authoritative` | booleano | Revoca el rol a quien las listas no nombren. Desactivado salvo que se pida. |

<a id="assignment-only-and-that-is-the-apis-limit"></a>
## Solo asignación, y ese es el límite de la API

La descripción de GitHub lista los roles de organización y los concede o revoca a
usuarios y equipos. **No tiene ningún endpoint que cree uno**, y ninguno en absoluto para los
roles de repositorio personalizados.

Así que un nombre de rol aquí es un rol que ya existe. Nombrar uno que no existe se
rechaza como nombre en lugar de tratarse como una petición para definirlo:

```text
1 not applied:

  (example-org: the organization itself)
    organization.roles.Release manager.users.example-lead: (unset) -> Release manager  [skipped: no organization role called "Release manager", and there is no endpoint that creates one, so this is a name rather than a definition]
```

Los roles de repositorio personalizados no se modelan en absoluto, por la misma razón.

<a id="why-these-are-names-and-ruleset-roles-are-numbers"></a>
## Por qué estos son nombres y los roles de los conjuntos de reglas son números

El listado de roles de organización relaciona un nombre con el identificador que reciben los
endpoints de asignación, así que un fichero puede decir `Security manager` y Octoform aun así puede enviar un
número.

Los [roles de repositorio](ruleset-rules.md#why-roles-are-numbers) de un conjunto de reglas no tienen
ningún listado así, y por eso siguen siendo identificadores numéricos. La diferencia no es una
cuestión de estilo; es qué búsquedas ofrece GitHub.

<a id="both-directions-are-sensitive"></a>
## Las dos direcciones son sensibles

Un rol de organización lleva permisos sobre toda la organización, así que
conceder uno llega a todos los repositorios que posee: el mismo argumento que hace sensible
[`base_permission`](organization.md#reach-and-why-eight-of-these-are-sensitive).
Revocarlo quita ese alcance.

Toda concesión y toda revocación se notifican como `sensitive`, sea cual sea
el rol.

<a id="authoritative-and-its-two-guards"></a>
## `authoritative` y sus dos salvaguardas

Por defecto es aditivo, así que nadie pierde un rol por no estar escrito. Las
salvaguardas son las que ya necesitaba la
[pertenencia a equipos](teams.md#authoritative-and-its-two-guards), por las mismas razones:

- **Las listas no nombran a nadie.** El rol se bloquea y nadie lo pierde. Revocárselo
  a todo el mundo es lo que parece una plantilla rellenada a medias. Nombra quién debe
  tener el rol, o quita `authoritative`.
- **El rol se le revocaría a la cuenta con la que está autenticada la ejecución.**
  Se bloquea todo cambio en ese rol, porque el rol puede ser el permiso
  que la cuenta necesita para volver a concedérselo. Añade la cuenta a `users` para aplicar el
  resto.

Lo que mira la segunda salvaguarda depende de las listas:

| El rol enumera | Se bloquea cuando |
| --- | --- |
| `users`, con o sin `teams` | `users` no nombra la cuenta, tenga o no el rol hoy |
| Solo `teams` | La cuenta tiene hoy el rol directamente |

En el ejemplo del principio, la ejecución tiene que estar autenticada como `example-auditor`
o `example-lead`.

Un rol bloqueado aparece bajo *not applied* con el motivo, y la ejecución termina con
`4`:

```text
1 not applied:

  (example-org: the organization itself)
    organization.roles.Security manager: (unset) -> nobody  [skipped: an authoritative role that names nobody would revoke it from everyone, which is not something a blank section should say]
```

Un equipo también puede ser la única razón por la que la cuenta tiene un rol. Revocar el rol a ese
equipo, o eliminar el equipo, se bloquea igualmente, salvo que la cuenta sea propietaria de la organización o que
otro equipo que se mantiene le dé el rol.

La cuenta de bot de una [GitHub App](../getting-started/authentication.md#tokens-of-a-github-app)
no puede tener un rol de organización, así que estas salvaguardas no se le aplican y las listas no tienen
que nombrarla.

> [!NOTE]
> **Cambiado en 0.6.0**
>
> Antes la salvaguarda solo miraba las cuentas, y un equipo podía quitar el rol a la
> cuenta que usaba la ejecución.

<a id="held-directly-or-through-a-team"></a>
## Tenerlo directamente o a través de un equipo

GitHub lista a una persona que tiene un rol a través de un equipo junto a las que lo tienen
directamente. Octoform compara `users` solo con las que lo tienen directamente:

- A una persona de `users` que tiene el rol a través de un equipo se le concede directamente.
- A una persona que lo tiene solo a través de un equipo no se lo revoca un rol autoritativo. Lo que
  decide es si el equipo está en `teams`.

> [!WARNING]
> **Corregido en 0.5.2**
>
> `0.5.1` revocaba un rol que solo enumeraba `teams` a la cuenta con la que estaba
> autenticada la ejecución. Ignoraba un rol que no nombraba a nadie, sin ninguna línea en
> el plan. Con la cuenta desconocida, seguía planificando revocaciones a
> equipos.

<a id="teams-the-same-run-is-creating"></a>
## Equipos que crea la misma ejecución

Un equipo al que se concede un rol y que esta ejecución también está creando espera a que el equipo exista, del
mismo modo que una [pertenencia](teams.md#creation-order-is-derived-not-written).
Si la creación del equipo falló, la concesión se bloquea en lugar de intentarse
contra un equipo que no existe.

<a id="observation-and-blocking"></a>
## Observación y bloqueo

- Los roles que no se han podido leer bloquean todas las asignaciones declaradas, en lugar de
  conceder un rol cuyos titulares actuales se desconocen.
- Un rol cuyos titulares no se han podido leer bloquea solo ese rol.
- Una cuenta personal no tiene roles de organización, y una declaración en una es un
  cambio bloqueado.

<a id="recovery"></a>
## Recuperación

Declara los titulares anteriores y vuelve a ejecutar. Un rol revocado se vuelve a conceder
nombrando al titular; la definición del rol nunca fue algo que Octoform pudiera
cambiar, así que no se puede haber perdido nada de ella.
