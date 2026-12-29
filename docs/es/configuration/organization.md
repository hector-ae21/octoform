---
title: El bloque de organización
description: Declara como estado deseado el perfil de una organización y las políticas de sus miembros, y entiende por qué algunos de esos ajustes llegan a todos los repositorios que posee.
nav: El bloque organization
---

Todo lo demás de una configuración describe un repositorio. El bloque `organization`
describe la cuenta que está por encima de ellos.

```yaml title="octoform.yml"
owner: example-org

organization:
  profile:
    description: Platform engineering for the example estate
    website: https://example.invalid
  members:
    base_permission: read
    create_public_repositories: false
    fork_private_repositories: false
```

> [!WARNING]
> **Corregido en 0.5.1**
>
> `0.5.0` aceptaba y validaba un bloque `organization` y después lo ignoraba:
> no se planificaba ni aplicaba nada de él, y nada lo decía. Desde `0.5.1`
> tiene efecto. Si tu fichero ya declara uno, el primer plan tras la
> actualización puede proponer cambios en la organización que escribiste hace meses.
> Lee ese plan antes de aplicarlo.

**Forma:** un objeto `organization` opcional en la raíz del fichero, o bajo
`owners.<login>`. En un fichero con varias cuentas, un bloque en la raíz se aplica
a todas ellas, y el bloque propio de cada cuenta
[se combina con él clave a clave](document-composition.md#how-layers-combine).
Decláralo bajo la cuenta cuando trate de una organización concreta.

El bloque tiene diez partes. Esta página cubre las dos primeras; cada una de las demás tiene
su propia página.

| Clave | Qué declara |
| --- | --- |
| `profile` | La identidad pública de la organización |
| `members` | Lo que los miembros pueden hacer sin que se les pregunte |
| [`properties`](custom-properties.md) | Definiciones de propiedades personalizadas |
| [`rulesets`](organization-rulesets.md) | Conjuntos de reglas dirigidos a los repositorios que seleccione la organización |
| [`teams`](teams.md) | Los equipos, su anidamiento y quién está en ellos |
| [`roles`](roles.md) | Quién tiene cada rol de organización |
| [`actions_policies`](actions-policies.md) | Qué eventos y personas pueden ejecutar workflows, en los repositorios que selecciones |
| [`actions`](organization-actions.md) | Cómo funciona GitHub Actions en toda la organización |
| [`security`](organization-security.md) | Configuraciones de seguridad, versiones inmutables y patrones de protección de push |
| [`dependabot`](dependabot.md#organizationdependabot) | Los repositorios que Dependabot puede leer y sus secretos |
| [`webhooks`](webhooks.md) | Webhooks que reciben los eventos de toda la organización |

<a id="it-is-planned-not-commanded"></a>
## Se planifica, no se ordena

Nada de esto tiene un comando propio. Los cambios de organización aparecen en el mismo
plan que los de repositorios, se confirman del mismo modo y se agrupan bajo un
encabezado que no puede confundirse con el nombre de un repositorio:

```text
2 change(s) across 0 repositories:

  (example-org: the organization itself)
    organization.profile.description: (unset) -> Platform engineering for the example estate
    organization.members.base_permission: write -> read
```

El encabezado cuenta repositorios, y aquí no cambia ninguno.

Una ejecución acotada con `--repo` o `--type` deja fuera todo esto y
[lo dice](../commands/index.md#narrowing-a-run). Planifica sin ninguna de las dos opciones para
revisar la organización.

Un ajuste que decide algo sobre todos los repositorios que posee una cuenta nunca
debería ser precisamente aquello de lo que nadie vio una diferencia. Esa es toda la razón para
ponerlo en el plan en lugar de detrás de un subcomando.

## `profile`

```yaml
organization:
  profile:
    name: Example Platform
    description: Platform engineering for the example estate
    company: Example
    website: https://example.invalid
    location: Remote
    email: platform@example.invalid
    twitter_username: example
```

| Campo | Tipo | Notas |
| --- | --- | --- |
| `name` | cadena o `null` | Nombre visible. No es el nombre de usuario, y establecerlo no cambia el nombre de la cuenta. |
| `description` | cadena o `null` | |
| `company` | cadena o `null` | |
| `website` | cadena o `null` | La API de GitHub llama `blog` a este campo. La configuración no, porque no tiene nada de blog. |
| `location` | cadena o `null` | |
| `email` | cadena o `null` | La dirección de contacto pública, que no es la de facturación. |
| `twitter_username` | cadena o `null` | |

Una cadena vacía y un valor sin establecer son la misma ausencia, así que declarar `''`
vacía un campo. `null` significa lo mismo que en el resto de la
configuración: dejar de gestionar esta clave en esta capa.

Todos los campos del perfil se notifican con riesgo `normal`. Cambiar la descripción de
una organización es un cambio de una descripción.

## `members`

Lo que los miembros pueden hacer sin preguntar a nadie.

```yaml
organization:
  members:
    base_permission: read
    create_repositories: true
    create_public_repositories: false
    create_private_repositories: true
    create_internal_repositories: false
    fork_private_repositories: false
    create_pages: true
    create_public_pages: false
    create_private_pages: true
    web_commit_signoff_required: true
    deploy_keys_enabled: false
    organization_projects: true
    repository_projects: false
```

| Campo | Tipo | Significado |
| --- | --- | --- |
| `base_permission` | `none`, `read`, `write`, `admin` | Lo que recibe cada miembro en cada repositorio, antes de que ninguna concesión le sume nada. |
| `create_repositories` | booleano | Si los miembros pueden crear repositorios. |
| `create_public_repositories` | booleano | |
| `create_private_repositories` | booleano | |
| `create_internal_repositories` | booleano | Solo Enterprise Cloud. GitHub lo ignora en el resto. |
| `fork_private_repositories` | booleano | Si se puede hacer fork de un repositorio privado de esta organización. |
| `create_pages` | booleano | |
| `create_public_pages` | booleano | |
| `create_private_pages` | booleano | |
| `web_commit_signoff_required` | booleano | Exige que todo commit hecho desde la web vaya firmado con sign-off, en toda la organización. |
| `deploy_keys_enabled` | booleano | Si los repositorios pueden usar claves de despliegue. |
| `organization_projects` | booleano | |
| `repository_projects` | booleano | |

<a id="reach-and-why-eight-of-these-are-sensitive"></a>
### Alcance, y por qué ocho de estos son sensibles

`base_permission` es un mínimo, no una concesión. Cada miembro tiene al menos ese
nivel en todos los repositorios que posee la organización, incluidos los que ninguna
configuración nombra y cuyo plan nadie estaba leyendo. Bajarlo quita
acceso a personas que nunca aparecieron en ninguna política; subirlo da
acceso a personas que ninguna política menciona.

El mismo argumento vale para los interruptores de creación, los forks, el sign-off de los commits web
y las claves de despliegue: cada uno decide algo sobre repositorios que todavía no
existen, o sobre todos a la vez. Esos ocho se notifican como `sensitive`:

- `base_permission`
- `create_repositories`
- `create_public_repositories`
- `create_private_repositories`
- `create_internal_repositories`
- `fork_private_repositories`
- `web_commit_signoff_required`
- `deploy_keys_enabled`

Los demás ajustes de miembros, y todos los campos del perfil, son `normal`.

<a id="one-deliberate-omission"></a>
### Una omisión deliberada

`members_allowed_repository_creation_type` no se modela. GitHub lo documenta
como en vías de retirada, y documenta que usarlo anula `create_repositories`,
así que un fichero que definiera ambos haría que ganara en silencio el campo que está de salida. Los
tres interruptores por visibilidad dicen lo mismo sin ese peligro.

Los valores de seguridad predeterminados para los repositorios nuevos faltan por una razón
del mismo tipo. GitHub documenta todos ellos como en vías de retirada en este endpoint en
favor de las configuraciones de seguridad del código, y una herramienta de gobierno no pinta nada
escribiendo un ajuste cuya propia API dice que se deje de usar.

<a id="personal-accounts"></a>
## Cuentas personales

Una cuenta personal no tiene bloque de perfil, ni políticas de miembros, ni propiedades
personalizadas, ni equipos, ni roles, ni conjuntos de reglas de organización. Declarar cualquiera
de ellos en una cuenta personal produce un cambio bloqueado que nombra la cuenta y
el motivo, así que un ajuste preestablecido compartido puede seguir compartiéndose:

```text
1 not applied:

  (example-personal: the organization itself)
    organization.members.base_permission: (unset) -> read  [skipped: "example-personal" is a personal account, which has none of the organization settings]
```

La ejecución termina con `4`, como con cualquier otro cambio bloqueado.
[`--strict`](../commands/inspect.md#declarations-that-do-not-apply) no
cambia nada en este caso.

<a id="observation-and-blocking"></a>
## Observación y bloqueo

La organización se lee una vez por cuenta, antes de tocar ningún repositorio.

- Los ajustes que no se han podido leer bloquean en lugar de planificarse por encima. No
  se supone ningún valor predeterminado para un ajuste de organización.
- Un valor concreto que no se puede leer solo se bloquea a sí mismo.
- Un cambio se aplica en un solo `PATCH`, antes de que empiece el trabajo en los repositorios, de modo que un
  permiso base rebajado nunca es, ni por un momento, más amplio de lo que pide el fichero.

<a id="recovery"></a>
## Recuperación

Declara el valor anterior y vuelve a ejecutar. No hay ningún comando de reversión; consulta
[incidentes y recuperación](../security/incidents-and-recovery.md) para ver qué puede
y qué no puede deshacer una segunda ejecución.

Quitar el bloque del fichero deja de gestionar esas claves. No restaura
lo que eran.
