---
title: Equipos y accesos
description: Declara equipos, su anidamiento y pertenencia, los titulares de roles de organización y las concesiones de acceso a repositorios que dan entrada a cada uno.
---

Cuatro mecanismos deciden si alguien puede llegar a un repositorio. Este ejemplo usa
los cuatro, y lo importante es dónde se declara cada uno.

```yaml title="octoform.yml" file="_examples/teams-and-access/octoform.yml"
# Who can reach what: teams, their membership, and the grants that let them in.
#
# Four mechanisms decide whether somebody can reach a repository, and they are
# declared in two different places on purpose:
#
#   organization.members.base_permission   a floor under every repository
#   organization.teams.<slug>.membership   who is on a team
#   organization.roles.<name>              who holds an organization role
#   access.teams / access.users            what a team or person may do *here*
#
# The last one is declared from the repository side even for teams, so there is
# one place to read a grant rather than two places for them to disagree.
#
#   export GITHUB_TOKEN=...
#   octoform inspect members --config octoform.yml   # who is here already
#   octoform plan            --config octoform.yml
#
# Every login below is fictitious. Replace them, and read `inspect members`
# before applying: a grant to somebody who is not in the organization becomes
# an invitation, and an invitation nobody accepts is access that never arrives.

version: 1
owner: example-org

organization:
  members:
    # Nothing is granted by default. Every path to a repository below is one
    # this file states.
    base_permission: none

  teams:
    # A parent. It has children, so it cannot be secret — GitHub does not keep
    # that shape, and octoform refuses it while planning rather than sending it.
    platform:
      name: Platform
      description: Owns the shared build and release tooling
      privacy: closed

    # A child. It names its parent by slug. If this run is creating `platform`
    # too, this team waits for it — and is blocked, not attempted, if that
    # creation fails.
    platform-on-call:
      name: Platform on-call
      parent: platform
      privacy: closed
      notifications: false
      membership:
        maintainers: [example-lead]
        members: [example-dev-a, example-dev-b]
        # Additive. Nobody is removed for not appearing above.
        #
        # `authoritative: true` asks for the other behavior and is refused in
        # two cases: when the lists name nobody, and when it would remove the
        # account the run is authenticated as.
        authoritative: false

    security:
      name: Security
      description: Reviews what reaches the default branch
      privacy: closed
      membership:
        maintainers: [example-security-lead]

  # Assignment only. There is no endpoint that creates an organization role, so
  # a name that matches nothing is refused as a name rather than treated as a
  # definition. Both granting and revoking are sensitive: a role reaches every
  # repository the organization owns.
  roles:
    Security manager:
      teams: [security]

defaults:
  access:
    teams:
      platform: maintain
      security: read

repos:
  example-service:
    access:
      teams:
        # Narrower than the default above, for this repository only.
        platform-on-call: admin
      users:
        # A direct collaborator. If they are not one yet, this becomes an
        # invitation, and octoform reads pending invitations so it is not sent
        # again on the next run.
        example-contractor: write

  example-archive:
    access:
      users:
        # Revocation is a word, not a deletion. Removing this line would stop
        # managing the grant; it would not take it away.
        example-former-contractor: none
```

<a id="the-four-paths"></a>
## Las cuatro vías

![Diagrama UML de cómo llega una persona a un repositorio: permiso base, rol de organización, concesión a un equipo o como colaborador directo](../../_assets/diagrams/access-reach.svg)

[Abrir el código fuente PlantUML](../../_assets/diagrams/sources/access-reach.puml)

| Vía | Se declara en | Alcanza |
| --- | --- | --- |
| [`base_permission`](../configuration/organization.md#members) | La organización | Todos sus repositorios |
| [Un rol de organización](../configuration/roles.md) | La organización | Todos sus repositorios |
| [Un equipo](../configuration/teams.md) más [`access.teams`](../configuration/access.md) | La organización y después el repositorio | Los repositorios que le dan acceso |
| [`access.users`](../configuration/access.md) | El repositorio | Ese repositorio |

El ejemplo parte de `base_permission: none`, así que cada vía de entrada a un
repositorio es una que declara el fichero. Es la disposición a la que merece la pena
aspirar, y es un cambio grande en una organización que lleva tiempo funcionando con
un mínimo de `read` o `write`; consulta el paso 2 del
[ejemplo de organización](organization.md#2-members-read-carefully).

<a id="why-a-team-grant-is-declared-on-the-repository"></a>
## Por qué la concesión a un equipo se declara en el repositorio

Un equipo se crea bajo `organization.teams`. Lo que puede *hacer* en un repositorio
se declara bajo el `access.teams` de ese repositorio.

Repartirlo así es deliberado. Una concesión tiene un solo sitio donde leerse; dos
sitios para declararla serían dos sitios para que se contradijeran. También implica
que la pregunta "¿quién puede llegar a este repositorio?" se responde leyendo la
política de ese repositorio, en lugar de buscar por todo el fichero los equipos que
lo mencionan.

<a id="nesting-and-the-order-it-forces"></a>
## El anidamiento y el orden que impone

`platform-on-call` nombra a `platform` como su padre. De ello se derivan tres cosas,
y ninguna depende del orden en que esté escrito el fichero:

- Si esta ejecución crea los dos, se intenta primero el padre.
- Si falla la creación del padre, el hijo queda **bloqueado** en lugar de enviarse a
  colgar de un equipo que no existe.
- Ninguno puede ser `secret`: un equipo con padre no puede serlo, y uno con hijos
  tampoco. Octoform rechaza esa forma al planificar en lugar de enviarla y que se la
  rechacen.

<a id="read-the-room-before-applying"></a>
## Mira el terreno antes de aplicar

```console
octoform inspect members --config octoform.yml
```

Cada login que nombra este fichero se comprueba contra las personas que la
organización tiene realmente:

```text
  named by the configuration but not in the organization:
    example-dev-b: organization.teams.platform-on-call.membership.members
    example-contractor: repos.example-service.access.users
```

Esas son las concesiones que se convertirán en invitaciones. Una invitación que
nadie acepta es un acceso que nunca llega mientras el fichero sigue afirmando que
sí.

Aplicar la primera línea envía a `example-dev-b` un correo con una invitación a la
*organización*, porque nadie puede estar en uno de sus equipos sin pertenecer a
ella. Si prefieres invitar a las personas de forma deliberada y antes que nada, hay
[un comando](../commands/members.md) que lo hace persona a persona:

```console
octoform members invite --user example-dev-b --role direct_member
```

<a id="removal-is-always-a-word"></a>
## Quitar siempre es una palabra escrita

Nada en este fichero quita a nadie por omisión.

- `access.users.example-former-contractor: none` revoca la concesión. Borrar la
  línea solo dejaría de gestionarla.
- `membership.authoritative: false`, el valor por defecto, significa que las listas
  de pertenencia añaden personas y nunca las quitan. Ponerlo en `true` es lo que
  pide las bajas. Incluso así, la pertenencia queda bloqueada cuando las listas no
  nombran a nadie, o dejan fuera a la cuenta con la que está autenticada la
  ejecución.

Las dos revocaciones se notifican como `destructive`. Sacar a alguien de un equipo
lo saca de todos los repositorios a los que llegaba ese equipo.
