---
title: octoform inspect
description: Consulta la configuración que ha resuelto Octoform y lo que cree que admite cada cuenta.
nav: Comandos de inspección
---

Cuatro comandos de solo lectura para responder a "¿por qué ha decidido eso?" sin
deducir la respuesta a partir de un plan. Ninguno modifica nada.

```console
octoform inspect config       --config octoform.yml
octoform inspect config       --config octoform.yml --owner example-org --format json
octoform inspect config       --config octoform.yml --repo example-service
octoform inspect capabilities --config octoform.yml
octoform inspect capabilities --config octoform.yml --repo example-service
octoform inspect members      --config octoform.yml
octoform inspect apps         --config octoform.yml
```

## `inspect config`

Imprime la configuración totalmente resuelta de las cuentas seleccionadas:
importaciones seguidas, políticas con nombre incorporadas y precedencia aplicada.
Funciona sin conexión, con la misma garantía que
[`config validate`](config.md): no necesita token.

Úsalo cuando un repositorio reciba un ajuste que no esperabas, o no reciba uno que sí.
La forma resuelta muestra qué valores sobrevivieron a la precedencia, sin tener que
rastrear las capas a mano.

<a id="where-each-value-comes-from"></a>
### De dónde sale cada valor

> [!NOTE]
> **Disponible desde 1.1.0**
>

`--repo <name>` muestra la política de un repositorio y qué capa y fichero
decidieron cada valor:

```console
octoform inspect config --config octoform.yml --repo example-service
```

```text
=== example-org ===
Repository: example-service
  type: library
  merge.allow_rebase: false              from types.library in shared.yml
  merge.delete_branch_on_merge: true     from owners.example-org.defaults in octoform.yml
  repo.homepage: (unset)                 canceled by owners.example-org.repos.example-service in octoform.yml
```

- Para cambiar un valor, edita la capa que nombra, o decláralo en una capa que
  [tenga prioridad sobre ella](../configuration/selection-and-precedence.md).
- `canceled by` significa que un `null` en esa capa deja de gestionar lo que declaró
  una capa más amplia.
- Una lista ocupa una sola línea, porque una capa la reemplaza entera.

El comando sigue funcionando sin conexión, así que no conoce un tipo que solo esté
guardado en GitHub. Cuando la configuración no diga el tipo del repositorio, indícalo
con `--type`:

```console
octoform inspect config --config octoform.yml --repo example-service --type library
```

Con varias cuentas, elige una con `--owner` o escribe `--repo owner/name`.

## `inspect capabilities`

Imprime, para cada cuenta seleccionada, lo que Octoform ha resuelto sobre ella y, por
tanto, lo que puede hacer. Este sí contacta con GitHub, porque ahí está la evidencia.

```text
Organization: example-org (id 12345678) — team plan
  organization-wide rulesets: available
  no declarations that do not apply to this owner

Personal account: example-personal (id 87654321)
  organization-wide rulesets: not available
  declarations that do not apply to this owner:
    classify.property: "example-personal" is a personal account, so "classify.property" does not apply: custom properties are an organization-only feature, so repository types come from the "repos" entries in the configuration file instead.
```

Cada línea es evidencia, no una suposición:

- el tipo de cuenta (organización o personal), resuelto con la API y no supuesto a
  partir de la configuración;
- la identidad numérica de la cuenta en GitHub, que es estable ante cambios de
  nombre y es contra la que verifica un
  [plan guardado](plan.md#saving-a-plan);
- si los conjuntos de reglas (rulesets) de ámbito de organización están
  disponibles: `available`, `not available`, o `unknown` cuando GitHub no dio una
  respuesta que lo resuelva;
- cada declaración de la configuración que no se aplica a este tipo de cuenta, con el
  motivo.

<a id="declarations-that-do-not-apply"></a>
### Declaraciones que no se aplican

Hay una declaración que puede **no ser aplicable**: `classify.property` en una cuenta
personal, porque las propiedades personalizadas solo existen en organizaciones. Se
notifica, nunca se ignora en silencio, y no afecta al resto de la ejecución.

`--strict` convierte ese informe en el código de salida `2`, antes de escribir nada.
Lo admiten `audit`, `plan`, `apply`, `classify` y `properties sync`.

Todo lo demás que solo puede tener una organización (un bloque `organization`,
`access.teams`, `properties`) se planifica en cambio como un **cambio bloqueado** en
una cuenta personal, con su motivo, y la ejecución termina con `4`. `--strict` no
cambia eso.

<a id="one-repository-at-a-time"></a>
### Un repositorio cada vez

`--repo <name>` limita la cuestión de los conjuntos de reglas a un repositorio e
informa de qué la respondió:

```console
octoform inspect capabilities --config octoform.yml --repo example-service
```

La disponibilidad de conjuntos de reglas en repositorios privados se decide por
repositorio a partir de un sondeo de solo lectura de la protección de la rama por
defecto, así que preguntar por la cuenta y preguntar por uno de sus repositorios son
preguntas realmente distintas. Consulta la
[capacidad en repositorios privados](../configuration/branches-and-rulesets.md#private-repository-capability).

## `inspect members`

Quién es propietario, miembro y colaborador de la organización, qué invitaciones
están en espera o han fallado y cuáles de las personas que nombra la configuración no
están en ninguna parte de ella.

Tiene su propia página junto a los tres comandos que cambian una pertenencia:
**[`octoform members`](members.md)**.

## `inspect apps`

> [!NOTE]
> **Disponible desde 0.8.0**
>

Enumera las GitHub Apps instaladas en la organización: los repositorios a los que
llega cada una, sus permisos, sus eventos, cuándo se instaló y si está suspendida.

```text
Organization: example-org
  example-deployer (installation 12345678)
    repositories: selected
    permissions: contents: read, deployments: write
    events: deployment
    installed 2026-03-02T09:14:00Z, updated 2026-11-20T16:40:00Z
```

Octoform no instala, cambia ni elimina apps. Un token clásico necesita `admin:org`.

<a id="output"></a>
## Salida

Todos admiten `--format json`, que envuelve su resultado en el sobre versionado que
describe el
[contrato de ejecución](execution-contract.md#json-output). Todos terminan con `0` si
tienen éxito y con `2` ante un error de configuración o de selector;
`inspect capabilities`, `inspect members` e `inspect apps` terminan con `3` cuando el
token no puede autenticarse y con `5` cuando GitHub falla. `inspect members` e
`inspect apps` terminan con `2` en una cuenta personal, que no tiene ninguna de las dos
cosas.
