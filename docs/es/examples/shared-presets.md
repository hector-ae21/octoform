---
title: Ajustes predefinidos compartidos
description: Reutiliza políticas de Octoform neutrales respecto al propietario desde raíces de organización y de cuenta personal.
nav: Ajustes compartidos
---

Estos cuatro ficheros separan la identidad de la cuenta de la política
reutilizable. Las dos configuraciones raíz importan los mismos ajustes
predefinidos de tipo de proyecto y de seguridad.

<a id="organization-root"></a>
## Raíz de organización

```yaml title="org.octoform.yml" file="_examples/shared-presets/org.octoform.yml"
# One of two owners sharing the same presets — this one is an organization.
# Compare with personal.octoform.yml: both import the exact same two files,
# and neither preset had to be written with either owner in mind.
#
# `org-name` is a placeholder — try it against your own organization:
#   export GITHUB_TOKEN=...
#   octoform plan --config org.octoform.yml --type npm-package

owner: org-name

classify:
  rules:
    - when: { file_exists: package.json }
      type: npm-package

imports:
  - presets/npm-library.yml
  - presets/security-baseline.yml
```

<a id="personal-account-root"></a>
## Raíz de cuenta personal

```yaml title="personal.octoform.yml" file="_examples/shared-presets/personal.octoform.yml"
# The other of the two owners — a personal account this time. Same presets,
# same result: the presets know about project types and security settings,
# never about who owns the repositories.
#
# `your-username` is a placeholder — try it against your own account:
#   export GITHUB_TOKEN=...
#   octoform plan --config personal.octoform.yml --type npm-package

owner: your-username

classify:
  rules:
    - when: { file_exists: package.json }
      type: npm-package

imports:
  - presets/npm-library.yml
  - presets/security-baseline.yml
```

<a id="project-type-preset"></a>
## Ajuste predefinido de tipo de proyecto

```yaml title="presets/npm-library.yml" file="_examples/shared-presets/presets/npm-library.yml"
# A preset: policy for one project type, with no owner of its own. Not runnable
# by itself — `octoform` requires an owner somewhere in the chain, and this
# file deliberately has none, so that importing it into the wrong account is
# impossible by construction rather than by remembering not to.
types:
  npm-package:
    environments:
      - name: npm
    rulesets:
      - name: version-branches
        target_branches: ['v*.x']
        required_approvals: 1
        required_checks: [verify]
        block_force_push: true
        block_deletion: true
```

<a id="security-preset"></a>
## Ajuste predefinido de seguridad

```yaml title="presets/security-baseline.yml" file="_examples/shared-presets/presets/security-baseline.yml"
# A second preset, orthogonal to the first: settings that apply regardless of
# project type. Imported alongside npm-library.yml to show that presets
# compose — each contributes what it knows about, and neither needs to know
# the other exists.
defaults:
  security:
    vulnerability_alerts: true
    automated_security_fixes: true
    private_vulnerability_reporting: true
  merge:
    delete_branch_on_merge: true
```

<a id="composition-rules"></a>
## Reglas de composición

Las importaciones se resuelven en relación con el fichero que las declara. Un
ajuste predefinido reutilizable puede omitir `owner`, mientras que la configuración
raíz resuelta debe aportar `owner` u `owners`. Las políticas se combinan según
[reglas documentadas](../configuration/document-composition.md#how-layers-combine);
una omisión o un bloque vacío no dicen nada y no borran un valor no relacionado
aportado por otro ajuste predefinido.

Mantén los ficheros importados en el mismo cambio revisado que sus raíces. Conviene
volver a generar un plan cada vez que cambie un ajuste predefinido, porque cada
propietario que lo importa puede recibir una política efectiva distinta.
