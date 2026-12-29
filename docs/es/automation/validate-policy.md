---
title: Validar una política
description: Comprueba una política de Octoform en una pull request sin ninguna credencial y muestra qué significa el cambio.
---

Este workflow comprueba un cambio de política antes de fusionarlo. Nunca contacta
con GitHub usando un token tuyo, así que es seguro para pull requests desde forks.

```yaml title=".github/workflows/validate-policy.yml" file="_examples/workflows/validate-policy.yml"
name: Validate policy

on:
  pull_request:

permissions:
  contents: read

concurrency:
  group: validate-policy-${{ github.ref }}
  cancel-in-progress: true

env:
  OCTOFORM: '@hector21/octoform@1.6.0'

jobs:
  validate:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          path: proposed
          persist-credentials: false
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ github.event.pull_request.base.sha }}
          path: current
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: '24'

      - name: Validate the proposed policy
        working-directory: proposed
        run: npx --yes "$OCTOFORM" config validate --config octoform.yml

      - name: Resolve both policies
        run: |
          for side in current proposed; do
            (cd "$side" && npx --yes "$OCTOFORM" inspect config --config octoform.yml) > "$side.txt"
          done

      - name: Show what the change means
        run: |
          {
            echo '## Effective policy change'
            echo
            echo '~~~~diff'
            diff --unified=3 current.txt proposed.txt || true
            echo '~~~~'
          } >> "$GITHUB_STEP_SUMMARY"
```

<a id="what-it-does"></a>
## Qué hace

1. Descarga la política propuesta y la que sustituiría.
2. Ejecuta `config validate`. Una clave desconocida, un valor incorrecto, un
   nombre duplicado o un token pegado hacen fallar el trabajo.
3. Resuelve ambas políticas y escribe la diferencia en el resumen del trabajo.

El tercer paso muestra el efecto del cambio, no solo las líneas editadas. Una
línea en `defaults` o en un ajuste predefinido compartido puede cambiar muchos
repositorios, y el resumen muestra la política con la que queda cada cuenta.

<a id="what-it-does-not-do"></a>
## Qué no hace

No compara la política con GitHub, porque para eso hace falta un token. El
[informe de desviación](drift-report.md) y el
[apply aprobado](reviewed-apply.md) lo hacen después del merge.

> [!WARNING]
> **No uses `pull_request_target`**
>
> Ese evento da al workflow acceso a los secretos mientras trabaja con ficheros
> de la pull request. Este workflow no necesita ningún secreto, así que no
> necesita ese evento.
