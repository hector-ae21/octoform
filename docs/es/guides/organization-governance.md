---
title: Poner una organización bajo gobernanza
description: Introduce Octoform en una organización que ya tiene repositorios, personas y equipos, en un orden en el que cada paso se puede revisar por sí solo.
nav: Gobernar la organización
---

Gobernar repositorios es aditivo: una política que gestiona tres ajustes deja
todo lo demás como está. Gobernar la **cuenta** no lo es, porque algunos de sus
ajustes son mínimos y máximos para repositorios que el fichero nunca nombra.

Esta guía es un orden para introducirlo. Cada paso se puede revisar por sí solo y
cada uno te dice algo que necesitas antes del siguiente.

<a id="before-anything-what-is-there"></a>
## Antes de nada: qué hay ahora

```console
octoform inspect capabilities --config octoform.yml
octoform inspect members      --config octoform.yml
```

El primero demuestra que la cuenta es una organización, te da su identidad
numérica y dice si tiene disponibles los conjuntos de reglas (rulesets) de
organización.

El segundo es el que la gente se salta, y es el que ahorra trabajo más adelante:

```text
Organization: example-org
  owners: example-lead
  members: example-dev-a, example-dev-b
  outside collaborators: example-contractor
  without two-factor authentication: not visible to this token
  invited and waiting:
    example-newcomer as direct_member, 61 day(s)
  named by the configuration but not in the organization:
    example-reviewer: organization.teams.reviewers.membership.members
```

Dos cosas que resolver antes de escribir más política. Una invitación que lleva
61 días esperando no se va a aceptar; retírala. Y `example-reviewer` no está en la
organización, así que aplicar esa línea le envía por correo una invitación a ella.
El plan lo muestra como un alta normal en un equipo: decide aquí si es lo que
quieres.

<a id="step-1-the-profile"></a>
## Paso 1: el perfil

Empieza por la parte que no llega a nada.

```yaml
organization:
  profile:
    description: Platform engineering for the example estate
    website: https://example.invalid
```

```console
octoform plan --config octoform.yml
```

Todos los campos del perfil son de riesgo `normal`. Este paso existe para
confirmar el token, la cuenta y el fichero, no para cambiar nada importante.

Ejecuta todos los planes de esta guía sin `--repo` ni `--type`: una ejecución
acotada deja fuera la organización.

> [!WARNING]
> **Corregido en 0.5.1**
>
> La `0.5.0` validaba el bloque `organization` y nunca lo aplicaba. Ninguno de
> estos pasos tenía efecto con esa versión.

Si el plan informa de que el cambio está bloqueado con *could not read the current
organization settings*, el token no puede administrar la organización. Arréglalo
antes de continuar, porque todo lo que viene después necesita más, no menos.

<a id="step-2-teams-before-the-things-that-name-them"></a>
## Paso 2: los equipos, antes que lo que los nombra

```yaml
organization:
  teams:
    platform:
      name: Platform
      privacy: closed
    platform-on-call:
      parent: platform
      privacy: closed
      membership:
        maintainers: [example-lead]
        members: [example-dev-a]
```

Los equipos van primero porque los [roles](../configuration/roles.md) y las
[concesiones de acceso a repositorios](../configuration/access.md) se refieren a
ellos por su slug, y una referencia a un equipo que no existe queda bloqueada.

Deja `authoritative` como está en esta fase. La pertenencia aditiva no puede
quitar a nadie, que es lo que quieres mientras las listas aún se escriben de
memoria.

Busca en el plan una cosa en particular: un equipo que creías que existía y que
aparece como una **creación**. Significa que el slug de tu fichero no es el que
usa GitHub, y la solución es [`rename_from`](../configuration/teams.md#rename_from),
no un segundo equipo.

<a id="step-3-property-definitions-if-you-use-them"></a>
## Paso 3: las definiciones de propiedades, si las usas

```yaml
organization:
  properties:
    tier:
      value_type: single_select
      allowed_values: [bronze, silver, gold]
      default_value: bronze
```

Las definiciones van antes que cualquier
[conjunto de reglas de organización](../configuration/organization-rulesets.md)
que seleccione por ellas, y antes que los valores de repositorio que las
responden.

Si el plan bloquea todas las definiciones con *could not read the current custom
property definitions*, no es un problema de cada propiedad: el endpoint de
escritura reemplaza, así que una definición que no se puede leer no se puede
escribir sin descartar campos que nadie ha mirado.

<a id="step-4-base_permission-deliberately"></a>
## Paso 4: `base_permission`, de forma deliberada

Este es el paso en el que conviene ir despacio.

```yaml
organization:
  members:
    base_permission: read
```

`base_permission` es un mínimo. Cada miembro tiene al menos ese nivel en todos
los repositorios de la organización, incluidos los que ninguna política nombra.
Bajarlo quita acceso a personas que nunca aparecieron en ningún fichero.

Antes de aplicarlo, averigua quién pierde qué. `inspect members` te da los
miembros; los repositorios a los que llegaban gracias al mínimo son los que ningún
bloque `access` menciona.

El orden seguro es añadir **primero** las concesiones explícitas, confirmarlas y
bajar el mínimo en una ejecución aparte:

```yaml
defaults:
  access:
    teams:
      platform: write
```

<a id="step-5-organization-rulesets-in-evaluate"></a>
## Paso 5: conjuntos de reglas de organización, en `evaluate`

Los conjuntos de reglas de organización necesitan un plan de organización de pago.
Sáltate este paso cuando `inspect capabilities` diga que no están disponibles.

```yaml
organization:
  rulesets:
    - name: watched-default-branches
      enforcement: evaluate
      target_branches: ['~DEFAULT_BRANCH']
      block_force_push: true
      repositories:
        properties:
          - name: tier
            values: [gold]
```

`evaluate` informa de lo que se habría bloqueado sin bloquearlo. En un conjunto de
reglas que selecciona por propiedad, es la única forma honesta de averiguar qué
abarca en realidad: la condición coincide con todo lo que hoy responda
`tier: gold`, incluido un repositorio que se cree mañana.

Déjalo evaluando una semana. Después ponlo en `active`.

<a id="step-6-github-actions"></a>
## Paso 6: GitHub Actions

Lee primero los ajustes actuales, en **Settings > Actions** de la organización. El
mínimo para los tokens de workflow es una buena primera línea y es fácil de
revisar:

```yaml
organization:
  actions:
    workflow_permissions:
      default: read
```

Los workflows que dependían de un token con permiso de escritura dejan de
funcionar hasta que pidan el permiso ellos mismos. Localízalos antes de aplicarlo.
Restringir qué actions se pueden ejecutar, o qué repositorios pueden usar Actions,
llega más lejos: hazlo en una ejecución aparte. Consulta los
[ajustes de Actions de la organización](../configuration/organization-actions.md).

<a id="step-7-roles-last"></a>
## Paso 7: los roles, al final

```yaml
organization:
  roles:
    Security manager:
      teams: [security]
```

Los roles van al final porque se refieren a equipos, y porque tanto conceder como
revocar uno es `sensitive`: un rol de organización llega a todos los repositorios
de la cuenta.

Un nombre de rol que no coincide con nada se rechaza como nombre. GitHub no tiene
ningún endpoint que cree un rol de organización, así que Octoform no puede
definirlo por ti.

<a id="when-to-turn-authoritative-on"></a>
## Cuándo activar `authoritative`

No hasta que las listas hayan sido correctas durante varias ejecuciones.

`authoritative: true` en la
[pertenencia a un equipo](../configuration/teams.md#authoritative-and-its-two-guards)
o en un [rol](../configuration/roles.md#authoritative-and-its-two-guards) es lo que
pide las bajas. Las protecciones te cubren ante los errores evidentes. Las listas
que no nombran a nadie se bloquean, igual que las que quitarían el equipo o el rol
a la cuenta con la que estás autenticado. Ninguna te protege de una lista que
simplemente está desactualizada.

> [!WARNING]
> **Corregido en 0.5.2**
>
> La `0.5.1` no protegía un rol que solo enumera equipos, e ignoraba sin decirlo
> las listas que no nombran a nadie.

Actívalo equipo por equipo y lee cada línea que termine en `-> (unset)` antes de
confirmar: cada una deja fuera a alguien. Sacar a alguien de un equipo es un
[cambio destructivo](../commands/apply.md#destructive-changes), así que `apply`
pide el login de la organización en lugar de una `y`.

<a id="what-stays-outside-the-file"></a>
## Qué queda fuera del fichero

La propia pertenencia a la organización. Añadir y quitar personas son
[tres comandos](../commands/members.md), una persona por invocación, y cada uno
dice lo que va a hacer y pregunta antes.

No es una omisión a la espera de completarse en una versión posterior. Una
invitación es un acto dirigido a una persona que recibe un correo por ello, y un
fichero que enumerara los miembros de forma autoritativa quitaría a alguien la
primera vez que se escribiera mal un nombre.

<a id="if-something-goes-wrong"></a>
## Si algo sale mal

No hay comando de reversión y, en los ajustes de ámbito de propietario, una
segunda ejecución recupera la mayor parte, pero no todo. Consulta
[incidentes y recuperación](../security/incidents-and-recovery.md), en particular
[cómo recuperarse de un cambio de ámbito de propietario](../security/incidents-and-recovery.md#recovering-from-an-owner-level-change).

<a id="related"></a>
## Contenido relacionado

- [El bloque de organización](../configuration/organization.md)
- [Ejemplo de organización](../examples/organization.md)
- [Ejemplo de equipos y accesos](../examples/teams-and-access.md)
- [Reconciliación del propietario](../architecture/behavior/owner-reconciliation.md)
