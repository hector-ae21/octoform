---
title: Informar de la desviación
description: Compara GitHub con la política de forma programada y mantén una issue actualizada con las diferencias.
nav: Informar de desviaciones
---

Este workflow genera un plan cada semana y nunca lo aplica. Mientras GitHub y la
política difieren, una issue contiene el plan actual. Cuando vuelven a coincidir,
el workflow la cierra.

```yaml title=".github/workflows/drift-report.yml" file="_examples/workflows/drift-report.yml"
name: Governance drift

on:
  workflow_dispatch:
  schedule:
    - cron: '17 6 * * 1'

permissions:
  contents: read

concurrency:
  group: governance-drift
  cancel-in-progress: false

env:
  OCTOFORM: '@hector21/octoform@1.6.1'
  TITLE: Governance drift

jobs:
  report:
    permissions:
      contents: read
      issues: write
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: '24'

      - name: Create a read-only token
        id: app
        uses: actions/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e # v3.5.0
        with:
          client-id: ${{ vars.OCTOFORM_CLIENT_ID }}
          private-key: ${{ secrets.OCTOFORM_PRIVATE_KEY }}
          owner: ${{ github.repository_owner }}
          permission-metadata: read
          permission-contents: read
          permission-administration: read

      - name: Compare GitHub with the policy
        id: plan
        env:
          GITHUB_TOKEN: ${{ steps.app.outputs.token }}
        run: |
          status=0
          npx --yes "$OCTOFORM" plan --config octoform.yml > plan.txt || status=$?
          echo "status=$status" >> "$GITHUB_OUTPUT"
          case "$status" in
            0 | 1 | 4) ;;
            *) exit "$status" ;;
          esac

      - name: Open, update or close the drift issue
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
          STATUS: ${{ steps.plan.outputs.status }}
          RUN_URL: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
        run: |
          issue=$(gh issue list --state open --search "in:title \"$TITLE\"" \
            --json number,title --jq "map(select(.title == env.TITLE)) | .[0].number // empty")

          if [ "$STATUS" = 0 ]; then
            if [ -n "$issue" ]; then
              gh issue close "$issue" --comment "GitHub matches the policy again: $RUN_URL"
            fi
            exit 0
          fi

          {
            echo "GitHub and the policy differ. [Workflow run]($RUN_URL)."
            echo
            echo '~~~~text'
            head --bytes=60000 plan.txt
            echo
            echo '~~~~'
          } > body.md
          if [ -n "$issue" ]; then
            gh issue edit "$issue" --body-file body.md
          else
            gh issue create --title "$TITLE" --body-file body.md
          fi
```

<a id="before-you-use-it"></a>
## Antes de usarlo

- [Configura la GitHub App](github-app.md) y guarda `OCTOFORM_CLIENT_ID` como
  variable y `OCTOFORM_PRIVATE_KEY` como secreto.
- Da al paso del token los permisos de lectura que necesite tu política. El
  ejemplo cubre ajustes de repositorio, ramas y conjuntos de reglas (rulesets).
- Mantén privado el repositorio de la política. La issue y el log nombran
  repositorios y ajustes, incluidos los privados.

<a id="how-to-read-the-result"></a>
## Cómo leer el resultado

| Estado de `plan` | Qué hace el workflow |
| --- | --- |
| `0` | Cierra la issue, si hay una abierta |
| `1` | Abre o actualiza la issue: hay cambios que aplicar |
| `4` | Abre o actualiza la issue: algo está bloqueado o no se pudo leer |
| Cualquier otro | Hace fallar el trabajo, porque no hay plan del que informar |

El workflow encuentra la issue por su título. Un plan largo se recorta en la
issue, y el log de la ejecución lo tiene completo.

Para comprobar reglas de metadatos en lugar de ajustes, usa `audit` de la misma
forma. El [ejemplo de auditoría programada](../examples/scheduled-audit.md) tiene
una política para ello.
