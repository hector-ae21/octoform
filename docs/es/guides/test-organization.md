---
title: Verificar contra una organización de pruebas
description: Demuestra que la gobernanza de organizaciones de Octoform converge, se mantiene convergida y rechaza lo que dice rechazar, en una organización que puedas permitirte desechar.
nav: Verificar con una organización de pruebas
---

Todo lo que hay en la [guía de organización](organization-governance.md) está
escrito para una organización que ya tiene personas y repositorios. Esta página
es para la ejecución anterior a esa: una organización desechable, donde averiguar
"qué hace realmente `base_permission: none` aquí" no cuesta nada.

Es además el procedimiento que sigue la propia verificación de versiones de
Octoform, por eso está escrito como un manual de operación y no como un consejo.

<a id="what-it-proves"></a>
## Qué demuestra

Tres cosas, ordenadas por lo fácil que es equivocarse en ellas:

1. **Convergencia.** Aplicar la política produce el estado que la política
   describe.
2. **Idempotencia.** Aplicarla otra vez no hace nada. Una segunda ejecución que
   todavía informa de cambios significa que un valor que Octoform escribe no es el
   valor que lee después, y ese es el defecto que este ejercicio busca.
3. **Rechazo.** Las cosas que Octoform dice que no hará, no las hace, aunque
   GitHub ejecutaría todas y cada una.

<a id="1-create-the-organization"></a>
## 1. Crea la organización

No hay comando para este paso ni forma de añadirlo: la API REST de GitHub no
tiene ningún endpoint que cree una organización. `/organizations` es un listado, y
el endpoint administrativo que puede crear una solo existe en GitHub Enterprise
Server.

Créala en [github.com/organizations/plan](https://github.com/organizations/plan)
con el plan Free, bajo un nombre que no te importe borrar. Borrarla después
también se hace solo desde la web, por el mismo motivo.

> [!WARNING]
> **Usa un nombre que nadie confunda con uno real**
>
> Todos los comandos de abajo admiten `--config`, y una configuración nombra su
> cuenta. Un manual que pone `--owner` en cada línea está a un copiar y pegar
> de ejecutarse contra la organización equivocada. Nombra el entorno de pruebas
> de modo que un error sea visible en la primera línea del plan.

<a id="2-seed-two-repositories"></a>
## 2. Siembra dos repositorios

Dos, no uno: un repositorio al que llegue el conjunto de reglas (ruleset) que
selecciona por propiedad y otro al que no llegue.

```console
gh repo create example-sandbox/example-sandbox-service --public --add-readme
gh repo create example-sandbox/example-sandbox-tool    --public --add-readme
```

Son repositorios públicos a propósito. Los conjuntos de reglas de repositorio y
algunos ajustes de seguridad no están disponibles en los repositorios privados de
una organización Free, y una ejecución de verificación debe medir Octoform y no un
nivel de plan.

<a id="3-find-out-what-this-organization-supports"></a>
## 3. Averigua qué admite esta organización

```console
octoform inspect capabilities --config octoform.yml
octoform inspect members      --config octoform.yml
```

Anota las dos cosas. Son la línea base contra la que se lee el resto de la
ejecución, y la primera decide cuánto de la política puede llegar a converger:

- **Conjuntos de reglas de organización no disponibles.** Es lo esperado en el
  plan Free. Esa parte de la política aparecerá como bloqueada con el motivo, lo
  que es una observación correcta y no un fallo. Anótalo y continúa.
- **Roles de organización no disponibles.** Lo mismo. Los roles se sondean en el
  paso 6 en lugar de hacerlos converger, precisamente por este motivo.

`inspect members` en una organización nueva debe mostrarte como único propietario,
a nadie más y ninguna invitación. También debe informar de que la configuración
nombra a `example-operator`, que no está en ninguna parte de la organización: es el
hallazgo funcionando correctamente, y el login que debes sustituir por el tuyo
antes de aplicar.

<a id="4-the-policy"></a>
## 4. La política

```yaml title="octoform.yml" file="_examples/test-organization/octoform.yml"
# The convergence half of the test-organization runbook.
#
# Everything here is meant to be applied twice. The first run creates it; the
# second must find nothing to do. A second run that still reports changes is
# the finding the whole exercise exists to produce, because it means a value
# octoform writes is not the value it reads back.
#
# Nothing here removes anything. The refusals are probed separately, in the
# runbook, so that a mistake in this file cannot delete anything on a real
# organization somebody pointed it at by accident.
#
#   export GITHUB_TOKEN=...
#   octoform plan  --config octoform.yml
#   octoform apply --config octoform.yml
#   octoform plan  --config octoform.yml     # must report nothing to do
#
# Replace `example-sandbox` with the disposable organization, and the two
# repository names with the two repositories seeded in it.

version: 1
owner: example-sandbox

organization:
  profile:
    description: Disposable organization for verifying octoform
    location: Nowhere

  # Normal risk, and reversible: the whole point of running this somewhere
  # disposable is that `none` here cannot lock anybody out of anything real.
  members:
    base_permission: none
    create_public_repositories: false
    fork_private_repositories: false

  # Defined here, answered by the repositories below. The second run proves
  # the carry-forward works: octoform reads the definition it wrote and finds
  # every field already correct, including the ones this file never restates.
  properties:
    tier:
      value_type: single_select
      description: How closely this repository is watched
      allowed_values: [bronze, gold]
      default_value: bronze
      values_editable_by: org_actors

  teams:
    # A parent, created first because the child names it. Neither team can be
    # secret: one has a child and the other has a parent.
    sandbox-platform:
      name: Sandbox platform
      description: Parent team, created before its child
      privacy: closed

    sandbox-on-call:
      name: Sandbox on-call
      parent: sandbox-platform
      privacy: closed
      notifications: false
      membership:
        # Additive. Removal is probed separately in the runbook, never here.
        authoritative: false
        maintainers: [example-operator]

  # Aimed by property rather than by name, so it also proves that a repository
  # answering `tier: gold` is reached without being listed anywhere.
  #
  # `evaluate` on purpose: this is a verification run, and evaluate reports
  # what would have been blocked without blocking it.
  rulesets:
    - name: sandbox-default-branches
      enforcement: evaluate
      target_branches: ['~DEFAULT_BRANCH']
      block_force_push: true
      block_deletion: true
      repositories:
        properties:
          - name: tier
            values: [gold]

defaults:
  access:
    teams:
      sandbox-platform: write

  labels:
    - name: sandbox
      color: '#0E8A16'
      description: Created by the octoform verification run

repos:
  example-sandbox-service:
    properties:
      tier: gold
    access:
      teams:
        sandbox-on-call: admin

  example-sandbox-tool:
    properties:
      tier: bronze
```

Nada en ella elimina nada. Los rechazos tienen su propio paso, para que un error
en el fichero no pueda borrar algo en una organización real a la que alguien la
apunte por accidente.

<a id="5-converge-then-converge-again"></a>
## 5. Converge y vuelve a converger

```console
octoform plan  --config octoform.yml
octoform apply --config octoform.yml
octoform plan  --config octoform.yml
```

Lee el primer plan antes de confirmar. Debe agrupar el trabajo de ámbito de
propietario bajo un encabezado que nombra la organización, y el de repositorios
bajo cada repositorio.

**El tercer comando es la prueba.** Debe informar de que no hay nada que hacer:

```text
2 repositories match the configuration. Nothing to do.
```

Un cambio bloqueado, como un conjunto de reglas de organización en el plan Free,
sigue apareciendo bajo *not applied* y la ejecución termina con `4`. Cualquier
*cambio* que siga apareciendo es una desviación que acaba de crear una ejecución,
y cada familia tiene una causa distinta que merece nombrarse aparte:

| Sigue apareciendo en la segunda ejecución | Qué significa |
| --- | --- |
| Una definición de propiedad | Un campo se escribe con un nombre y se lee con otro, o la conservación de valores ha descartado algo |
| Un equipo | El slug que declara el fichero no es el que GitHub asignó a partir del nombre visible |
| Una pertenencia | No se está contando una invitación pendiente como alguien a quien ya se ha pedido |
| Una concesión de acceso | El nivel de permiso se compara en otra de las grafías de GitHub |
| Un conjunto de reglas | Una regla se lee con una forma distinta de la que se envió |
| Una etiqueta | La comparación del color no normaliza el `#` inicial o las mayúsculas |

<a id="6-probe-the-refusals"></a>
## 6. Sondea los rechazos

Cada uno de estos debe ser **rechazado** y decir por qué. Ninguno es un error de
la API: GitHub los ejecuta todos sin problema.

Añádelos de uno en uno a la política, ejecuta `plan`, lee el motivo y vuelve a
quitarlos. `plan` es de solo lectura, así que ninguno necesita aplicarse para
demostrarse.

<a id="the-last-owner-and-yourself"></a>
### El último propietario, y tú mismo

```console
octoform members remove --user <your-own-login>
```

En una organización nueva se rechaza por partida doble, ya que eres a la vez el
único propietario y la cuenta con la que está autenticada la ejecución:

```text
Refused: "<login>" is the only owner of this organization, and an organization with no owners cannot be administered by anybody; "<login>" is the account this run is authenticated as, and it could not put itself back.
```

<a id="an-authoritative-membership-that-names-nobody"></a>
### Una pertenencia autoritativa que no nombra a nadie

```yaml
sandbox-on-call:
  membership:
    authoritative: true
```

> an authoritative membership that names nobody would empty the team, which is
> not something a blank section should say

La `0.5.1` la ignoraba, sin ninguna línea en el plan.

<a id="an-authoritative-membership-that-would-remove-you"></a>
### Una pertenencia autoritativa que te dejaría fuera

```yaml
sandbox-on-call:
  membership:
    authoritative: true
    members: [example-someone-else]
```

> it would remove "&lt;login&gt;", the account this run is authenticated as,
> which could be the last change that account can make to this team

<a id="deleting-a-parent-whose-children-are-declared"></a>
### Borrar un equipo padre cuyos hijos están declarados

```yaml
sandbox-platform:
  mode: absent
```

> deleting it would delete sandbox-on-call with it, which the configuration
> declares should exist

<a id="a-secret-team-with-a-parent"></a>
### Un equipo secreto con padre

```yaml
sandbox-on-call:
  parent: sandbox-platform
  privacy: secret
```

> a team with a parent cannot be secret, so declare privacy closed or leave it
> out

<a id="teams-whose-parents-lead-back-round"></a>
### Equipos cuyos padres forman un ciclo

```yaml
sandbox-platform:
  parent: sandbox-on-call
sandbox-on-call:
  parent: sandbox-platform
```

> its parents lead back to itself: sandbox-platform under sandbox-on-call under
> sandbox-platform

<a id="a-role-that-does-not-exist"></a>
### Un rol que no existe

```yaml
organization:
  roles:
    Sandbox release manager:
      users: [example-operator]
```

> no organization role called "Sandbox release manager", and there is no
> endpoint that creates one, so this is a name rather than a definition

<a id="an-organization-ruleset-selected-two-ways-at-once"></a>
### Un conjunto de reglas de organización que selecciona de dos formas a la vez

```yaml
repositories:
  include: [example-sandbox-service]
  properties:
    - name: tier
      values: [gold]
```

> declare repositories by name or by property, not both: GitHub takes one
> repository condition beside the refs

<a id="a-merge-queue-on-an-organization-ruleset"></a>
### Una cola de merge en un conjunto de reglas de organización

```yaml
organization:
  rulesets:
    - name: sandbox-default-branches
      target_branches: ['~DEFAULT_BRANCH']
      merge_queue:
        merge_method: SQUASH
      repositories:
        include: ['~ALL']
```

> a merge queue rule is not among the rules an organization ruleset can carry

<a id="7-probe-the-personal-account-boundary"></a>
## 7. Sondea la frontera de la cuenta personal

La misma política, apuntada a una cuenta personal, debe bloquear todas las
declaraciones exclusivas de organización **antes** de cualquier llamada que
modifique algo:

```console
octoform plan --config personal.octoform.yml
```

Cada parte del bloque `organization`, cada concesión de `access.teams` y cada
valor de propiedad aparece bajo *not applied*, con un motivo que nombra la cuenta
personal o dice que la función no existe allí. Las etiquetas se siguen
planificando. La ejecución termina con `4`.

`--strict` no cambia nada aquí. Afecta a una declaración que esta política no
hace,
[`classify.property`](../commands/inspect.md#declarations-that-do-not-apply).

<a id="8-record-what-the-plan-tier-decided"></a>
## 8. Anota qué decidió el nivel de plan

Todo lo que la ejecución haya marcado como bloqueado porque esta organización no
lo admite merece anotarse junto al nivel de plan, porque es la diferencia entre
"Octoform no puede hacer esto" y "esta organización no puede". En un plan sin esa
nota las dos cosas parecen idénticas, y solo una es un defecto.

<a id="9-throw-it-away"></a>
## 9. Deséchala

Borra la organización en sus ajustes. Solo desde la web, igual que al crearla.

Borrar la organización es la única limpieza necesaria, y es la razón por la que
este manual usa una desechable en lugar de un equipo sobrante en una organización
real: un equipo borrado, una definición de propiedad borrada y las pertenencias a
equipos de un miembro eliminado
[no se pueden recuperar](../security/incidents-and-recovery.md#what-a-second-run-cannot-recover),
y en una ejecución de verificación es justo donde quieres poder despreocuparte.
