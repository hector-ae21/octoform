---
title: Gobierna organizaciones y repositorios de GitHub como estado declarado
description: Revisa y aplica una gobernanza coherente en GitHub, desde las políticas de miembros de una organización hasta las etiquetas de un repositorio, a partir de una única política explícita.
nav: Inicio
hero:
  eyebrow: Gobernanza declarativa de GitHub · Octoform 1.x
  title: Haz visible la política de GitHub
  highlight: antes de que sea real
  lead: Octoform compara una política YAML explícita con el estado actual de tu organización de GitHub y de sus repositorios, construye un plan determinista y aplica solo los cambios que apruebas.
actions:
  - label: Crea tu primer plan
    page: getting-started/index
    primary: true
  - label: Explora la arquitectura
    page: architecture/index
    primary: false
facts:
  - value: MIT
    label: Licencia de código abierto
  - value: Node.js 22+
    label: Requisito del paquete npm
  - value: npm
    label: Publicado como @hector21/octoform
  - value: 1.x
    label: Línea documentada, con su contrato estable
---

octoform plan

```text
3 change(s) across 1 repositories:

  (example-org: the organization itself)
    organization.members.base_permission: write -> read
    organization.teams.platform-on-call: (unset) -> platform-on-call (Platform on-call); closed; under platform

  example-service
    access.teams.platform: (unset) -> maintain
```

Octoform 1.x tiene un [contrato estable](releases/compatibility.md) y se publica en npm como [`@hector21/octoform`](https://www.npmjs.com/package/@hector21/octoform).

<a id="governance-is-a-reviewable-workflow"></a>
## La gobernanza es un flujo que se revisa

Cada ejecución separa lo que quieres, lo que GitHub
expone en este momento y lo que Octoform tiene permitido cambiar de verdad.

<a id="describe-only-what-you-manage"></a>
### Describe solo lo que gestionas

*01 · Declarar*

Los ajustes omitidos no se tocan y nada se elimina porque se haya dejado fuera
una línea. Los valores por defecto, los tipos de repositorio y las excepciones
por repositorio se resuelven campo a campo en una única política efectiva.

<a id="see-drift-and-blocked-work"></a>
### Ve la desviación y el trabajo bloqueado

*02 · Revisar*

El plan identifica los valores actuales y los deseados, los avisos, las
capacidades no disponibles y las operaciones que el token suministrado no puede
demostrar que sean seguras.

<a id="confirm-deliberate-changes"></a>
### Confirma los cambios deliberados

*03 · Aplicar*

Octoform presenta las operaciones previstas antes de modificar nada e informa de
cada resultado sin tratar un estado ilegible como permiso para sobrescribirlo.

<a id="start-with-the-smallest-useful-policy"></a>
## Empieza con la política útil más pequeña

```yaml title="octoform.yml"
owner: your-account

defaults:
  features:
    wiki: false
  security:
    vulnerability_alerts: true
```

El ejemplo gestiona dos ajustes explícitos y no afirma nada sobre el resto. Genera
un plan de solo lectura antes de plantearte aplicarlo:

```console
octoform plan --config octoform.yml
```

[Sigue el inicio rápido completo →](getting-started/index.md)

<a id="safety-is-part-of-the-model"></a>
## La seguridad forma parte del modelo

<a id="omission-means-unmanaged"></a>
### Omitir significa no gestionar

Una configuración corta no puede convertirse en silencio en una orden de
desactivar o borrar ajustes que nunca declaraste.

<a id="capability-comes-from-evidence"></a>
### La capacidad sale de las pruebas

El tipo de propietario, la visibilidad del repositorio, los permisos del token y
las respuestas de GitHub deciden si una operación está disponible, no el nombre
de un plan comercial escrito en el código.

<a id="uncertainty-blocks-mutation"></a>
### La incertidumbre bloquea la escritura

Si Octoform no puede leer suficiente estado para producir una comparación fiable,
el plan muestra el bloqueo en lugar de inventar una respuesta de apariencia
segura.

<a id="the-account-not-only-its-repositories"></a>
## La cuenta, no solo sus repositorios

Octoform 1.x gobierna la organización que está por
encima de los repositorios: su perfil, lo que pueden hacer los miembros, sus
ajustes de GitHub Actions, sus propiedades personalizadas, los rulesets que
dirige a los repositorios que selecciona, sus equipos y sus roles. Todo aparece en
el mismo plan y todo se confirma del mismo modo.

<!-- cards -->

- **[El alcance se declara, no se descubre](configuration/organization.md)**

  <a id="reach-is-stated-not-discovered"></a>
  Un permiso base, un ruleset de organización y un rol de organización llegan cada
  uno a todos los repositorios de la cuenta, incluidos los que ninguna política
  nombra. Cada uno se marca como `sensitive` antes de aplicarse.

  [Lee el bloque de organización](configuration/organization.md)

- **[La pertenencia pregunta antes](commands/members.md)**

  <a id="membership-asks-first"></a>
  Invitar, quitar o convertir a una persona es un comando que la nombra, dice lo que
  va a pasar y espera. Una invitación va dirigida a una persona y no se reconcilia
  según un horario.

  [Lee los comandos de miembros](commands/members.md)

- **[Nada se elimina por omisión](guides/organization-governance.md)**

  <a id="nothing-is-removed-by-omission"></a>
  Cada recurso eliminable tiene una palabra que hay que escribir: `none` para una
  concesión, `mode: absent` para un equipo, una etiqueta o la definición de una
  propiedad. Borrar una línea deja de gestionar algo; nunca lo destruye.

  [Sigue la guía de organización](guides/organization-governance.md)

<!-- /cards -->

> [!NOTE]
> **Documentación vigente:** este sitio cubre todas las versiones `1.x` de Octoform.
> Lo que llegó después de `1.0.0` indica desde qué versión funciona. Consulta
> [qué trae cada versión](releases/index.md#what-each-version-brings).

<a id="find-your-way"></a>
## Encuentra tu camino

<!-- cards two -->

- **[Guías](guides/index.md)**

  <a id="guides"></a>
  Planificar y aplicar, gobernar una organización y trabajar con varias cuentas.

  [Abre las guías](guides/index.md)

- **[Referencia](reference/index.md)**

  <a id="reference"></a>
  Comandos, claves de configuración, códigos de salida y el esquema de la política.

  [Abre la referencia](reference/index.md)

- **[Arquitectura](architecture/index.md)**

  <a id="architecture"></a>
  Requisitos, estructura, comportamiento, confianza y entrega, con diagramas.

  [Abre la arquitectura](architecture/index.md)

- **[Versiones](releases/index.md)**

  <a id="releases"></a>
  Qué trae cada versión y qué se mantiene igual en 1.x.

  [Abre las versiones](releases/index.md)

<!-- /cards -->

<a id="github-or-gitlab"></a>
## GitHub o GitLab

¿Cuál necesitas? Octoform es para GitHub. El mismo enfoque para GitLab es
Kitsuform. Son dos herramientas independientes y sus ficheros de política no son
intercambiables.

<!-- cards two -->

- **[GitHub](getting-started/index.md)**

  <a id="github"></a>
  Octoform, documentado aquí.

  [Empieza con Octoform](getting-started/index.md)

- **[GitLab](https://docs.harrechea.dev/es/kitsuform/)**

  <a id="gitlab"></a>
  Kitsuform tiene su propio sitio.

  [Abre la documentación de Kitsuform](https://docs.harrechea.dev/es/kitsuform/)

<!-- /cards -->
