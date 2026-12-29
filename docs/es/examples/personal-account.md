---
title: Cuenta personal
description: Gobierna repositorios personales con clasificación local y conjuntos de reglas de repositorio.
---

Octoform determina el tipo de propietario a partir de GitHub y no de una opción de
configuración. Por eso este ejemplo usa funciones que siguen teniendo sentido en
una cuenta personal y evita las propiedades personalizadas de organización.

<a id="configuration"></a>
## Configuración

```yaml title="octoform.yml" file="_examples/personal-account/octoform.yml"
# Configuring one person's own repositories, not an organization's.
#
# octoform tells the two apart by asking the API. `your-username` below is a
# placeholder — put your own GitHub username there, or someone else's, and
# that alone decides what happens:
#
#   - There is no custom properties API for a personal account, so
#     `classify.property` below is simply not used; type comes from
#     `classify.rules` or from `repos.<name>.type`.
#   - There is no organization-wide ruleset feature either — that was never
#     an organization-only limitation to begin with, on a personal account it
#     does not exist as a concept. Per-repository rulesets still apply.
#   - Running this against your OWN account (the one the token belongs to)
#     sees private repositories too, via GitHub's authenticated-user
#     endpoint. Running it against someone else's username only ever sees
#     their public repositories, regardless of whose token is used.
#
# Try it (read-only, needs nothing beyond a plain token):
#   export GITHUB_TOKEN=...
#   octoform plan --config octoform.yml

owner: your-username

classify:
  rules:
    - when: { file_exists: package.json }
      type: npm-package
    - when: { file_exists: Cargo.toml }
      type: rust-crate

audit:
  require_description: { visibility: public }
  max_topics: 10

defaults:
  merge:
    delete_branch_on_merge: true
  security:
    vulnerability_alerts: true

types:
  npm-package:
    rulesets:
      - name: main-branch
        target_branches: ['~DEFAULT_BRANCH']
        block_force_push: true
```

<a id="how-selection-works"></a>
## Cómo funciona la selección

- Cuando el token pertenece a `your-username`, el descubrimiento autenticado
  puede incluir los repositorios privados que la credencial puede inspeccionar.
- Cuando el propietario configurado es otra persona, el descubrimiento de GitHub
  solo expone los repositorios públicos de esa persona.
- `package.json` y `Cargo.toml` aportan evidencia local de clasificación.
- La política `npm-package` añade un conjunto de reglas (ruleset) de
  repositorio; la disponibilidad se decide según el tipo de propietario, la
  visibilidad, los permisos y las respuestas de GitHub.

<a id="review-before-apply"></a>
## Revisa antes de aplicar

Comprueba primero el conjunto de repositorios planificado. En particular, verifica
la visibilidad de los repositorios privados, el tipo de proyecto deducido y si
activar las alertas de vulnerabilidades o cambiar el comportamiento de merge
encaja con el modelo de funcionamiento de cada repositorio.
