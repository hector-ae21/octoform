---
title: Organización
description: Gobierna el perfil de una cuenta, las políticas de miembros, las propiedades personalizadas y los conjuntos de reglas de organización en el mismo plan revisado que sus repositorios.
---

La cuenta que está por encima de los repositorios, declarada como estado y revisada
en el mismo plan. Es la forma que introdujo la línea 0.5.

```yaml title="octoform.yml" file="_examples/organization/octoform.yml"
# Governing the account itself, not only its repositories — the shape 0.5
# introduced.
#
# Everything under `organization` describes the account above the repositories:
# its public identity, what its members may do without asking, the custom
# properties it defines, and the rulesets it aims at repositories it selects.
#
# None of it has a command of its own. It appears in the same plan as the
# repository changes, grouped under a heading that names the account, and is
# confirmed the same way:
#
#   export GITHUB_TOKEN=...
#   octoform plan  --config octoform.yml
#   octoform apply --config octoform.yml
#
# The account is brought into agreement with this file before any repository is
# touched, so a lowered base permission is never briefly wider than it says.
#
# `example-org` is a placeholder. Replace it before running anything.

version: 1
owner: example-org

organization:
  profile:
    description: Platform engineering for the example estate
    website: https://example.invalid
    location: Remote

  # Eight of these reach every repository the organization owns, including
  # ones this file never names, so the plan reports them as sensitive.
  # `base_permission` is a floor: no repository policy can go below it.
  members:
    base_permission: read
    create_public_repositories: false
    create_private_repositories: true
    fork_private_repositories: false
    web_commit_signoff_required: true

  # The organization *defines* a property here. A repository *answers* it under
  # its own `properties`, further down. The two are not interchangeable.
  #
  # The definition endpoint replaces rather than patches, so octoform reads the
  # current definition and carries forward every field this file omits.
  properties:
    tier:
      value_type: single_select
      description: How closely this repository is watched
      allowed_values: [bronze, silver, gold]
      default_value: bronze
      values_editable_by: org_actors

  # Aimed at whatever the condition matches — which can include repositories
  # this file never lists. Every organization ruleset is reported as sensitive
  # for that reason.
  #
  # Run it once with `enforcement: evaluate`. That reports what would have been
  # blocked without blocking it, and it is the only honest way to find out what
  # a property condition actually covers.
  rulesets:
    - name: watched-default-branches
      enforcement: evaluate
      target_branches: ['~DEFAULT_BRANCH']
      block_force_push: true
      block_deletion: true
      require_pull_request: true
      required_approvals: 1
      repositories:
        properties:
          - name: tier
            values: [gold, silver]

defaults:
  merge:
    delete_branch_on_merge: true

types:
  service:
    # The repository's half of the property defined above. Changing this can
    # change which organization rulesets reach the repository, which is why a
    # property value is sensitive too.
    properties:
      tier: gold

repos:
  example-service:
    type: service
  example-sandbox:
    properties:
      tier: bronze
```

<a id="what-the-plan-looks-like"></a>
## Qué aspecto tiene el plan

Los cambios de organización se agrupan bajo un encabezado que no se puede
confundir con el nombre de un repositorio; un repositorio puede llamarse igual que
la organización que lo posee:

```text
6 change(s) across 1 repositories:

  (example-org: the organization itself)
    organization.profile.description: (unset) -> Platform engineering for the example estate
    organization.members.base_permission: write -> read
    organization.properties.tier: (unset) -> single_select; description=How closely this repository is watched; default_value=bronze; allowed_values=bronze|silver|gold; values_editable_by=org_actors
    organization.rulesets.watched-default-branches: (unset) -> branch: ~DEFAULT_BRANCH; evaluate; 1 approval(s); no force-push; no deletion; repositories where tier is gold or silver

  example-service
    merge.delete_branch_on_merge: (unset) -> true
    properties.tier: (unset) -> gold
```

El encabezado solo cuenta repositorios. Un conjunto de reglas (ruleset) de
organización necesita un
[plan de organización de pago](../configuration/organization-rulesets.md); en otro
caso se informa como bloqueado.

El trabajo de ámbito de propietario se aplica primero, y el conjunto de reglas de
organización al final de él, porque es el que llega más lejos. Consulta la
[reconciliación del propietario](../architecture/behavior/owner-reconciliation.md).

<a id="the-order-to-introduce-this-in"></a>
## El orden en el que introducirlo

No lo apliques todo de una vez contra una organización que tenga repositorios. Cada
uno de los tres pasos siguientes tiene un modo de fallo distinto, y separarlos es
lo que permite revisar cada uno.

<a id="1-the-profile-alone"></a>
### 1. Solo el perfil

```console
octoform plan --config octoform.yml
```

Comenta `members`, `properties` y `rulesets` en la primera ejecución. El perfil es
de riesgo `normal` y no llega a nada; es la forma más barata de confirmar que el
token, la cuenta y el fichero funcionan.

<a id="2-members-read-carefully"></a>
### 2. `members`, leído con atención

`base_permission` es un mínimo bajo todos los repositorios de la organización,
incluidos los que este fichero nunca nombra. Bajarlo quita acceso a personas que
nunca aparecieron en ninguna política.

Antes de aplicarlo, averigua quiénes son:

```console
octoform inspect members --config octoform.yml
```

<a id="3-the-ruleset-in-evaluate-first"></a>
### 3. El conjunto de reglas, primero en `evaluate`

El ejemplo se entrega con `enforcement: evaluate` a propósito. Una condición por
propiedad abarca todo lo que responda hoy `tier: gold`, incluidos los
repositorios que se añadan mañana, y `evaluate` informa de lo que se habría
bloqueado sin bloquearlo.

Cámbialo a `active` cuando hayas visto una semana de eso.

<a id="definitions-and-values-are-different-halves"></a>
## Definiciones y valores son dos mitades distintas

`organization.properties.tier` define la propiedad. `properties.tier` bajo
`types.service` la responde. Ninguna puede sustituir a la otra, y que la palabra se
repita es cosa de GitHub.

El endpoint de definiciones reemplaza en lugar de parchear, así que Octoform lee la
definición actual y conserva todos los campos que este fichero no menciona. Por eso
corregir una descripción no restablece en silencio quién puede editar los valores,
que es justo lo que hacían las versiones anteriores.

<a id="what-is-not-in-this-file"></a>
## Qué no está en este fichero

La pertenencia a la propia organización. Eso son
[tres comandos](../commands/members.md), no una declaración, y este ejemplo lo deja
fuera a propósito: un fichero que enumerara los miembros de forma autoritativa
quitaría a alguien la primera vez que se escribiera mal un nombre.

Consulta el [ejemplo de equipos y accesos](teams-and-access.md) para ver quién está
en cada equipo y a qué puede llegar cada uno.
