---
title: Aplicar un plan aprobado
description: Planifica con un token de solo lectura, espera a que una persona apruebe y aplica exactamente el plan aprobado.
---

Este workflow separa el plan del cambio. El primer trabajo lee GitHub y guarda el
plan. El segundo espera hasta que alguien lo apruebe y aplica ese plan y nada más.

```yaml title=".github/workflows/reviewed-apply.yml" file="_examples/workflows/reviewed-apply.yml"
name: Apply policy

on:
  workflow_dispatch:
    inputs:
      allow_destructive:
        description: Also apply destructive changes
        type: boolean
        default: false

permissions:
  contents: read

concurrency:
  group: governance-apply
  cancel-in-progress: false

env:
  OCTOFORM: '@hector21/octoform@1.6.0'

jobs:
  plan:
    if: github.ref == format('refs/heads/{0}', github.event.repository.default_branch)
    runs-on: ubuntu-latest
    timeout-minutes: 15
    outputs:
      pending: ${{ steps.plan.outputs.pending }}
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

      - name: Save the plan
        id: plan
        env:
          GITHUB_TOKEN: ${{ steps.app.outputs.token }}
        run: |
          status=0
          npx --yes "$OCTOFORM" plan --config octoform.yml --out plan.json --expires-in 120 > plan.txt || status=$?
          {
            echo '~~~~text'
            head --bytes=900000 plan.txt
            echo
            echo '~~~~'
          } >> "$GITHUB_STEP_SUMMARY"
          case "$status" in
            0) echo 'pending=false' >> "$GITHUB_OUTPUT" ;;
            1 | 4) echo 'pending=true' >> "$GITHUB_OUTPUT" ;;
            *) exit "$status" ;;
          esac

      - name: Hand the plan over
        if: steps.plan.outputs.pending == 'true'
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: governance-plan
          path: plan.json
          retention-days: 1
          if-no-files-found: error

  apply:
    needs: plan
    if: needs.plan.outputs.pending == 'true'
    environment: governance
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: '24'
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: governance-plan

      - name: Create a token that can write
        id: app
        uses: actions/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e # v3.5.0
        with:
          client-id: ${{ vars.OCTOFORM_CLIENT_ID }}
          private-key: ${{ secrets.OCTOFORM_PRIVATE_KEY }}
          owner: ${{ github.repository_owner }}
          permission-metadata: read
          permission-contents: read
          permission-administration: write

      - name: Apply the approved plan
        env:
          GITHUB_TOKEN: ${{ steps.app.outputs.token }}
          DESTRUCTIVE: ${{ inputs.allow_destructive && '--allow-destructive' || '' }}
        run: npx --yes "$OCTOFORM" apply --plan plan.json --config octoform.yml --yes $DESTRUCTIVE
```

<a id="before-you-use-it"></a>
## Antes de usarlo

1. [Configura la GitHub App](github-app.md).
2. Crea el entorno `governance` en el repositorio de la política. Añade como
   revisores obligatorios a las personas que pueden aprobar, impide la
   autorrevisión y permite desplegar solo a la rama por defecto.
3. Da a cada paso de token los permisos que necesite tu política: lectura en el
   primer trabajo, escritura en el segundo.

> [!NOTE]
> **Revisores obligatorios y repositorios privados**
>
> GitHub ofrece revisores obligatorios en repositorios privados solo con algunos
> planes. Comprueba que el entorno pide aprobación antes de confiar en ello. Sin
> ese paso, el segundo trabajo arranca de inmediato.

<a id="what-the-approver-sees"></a>
## Qué ve quien aprueba

El resumen del primer trabajo contiene el plan. Después de leerlo, quien aprueba
abre **Review deployments** y aprueba o rechaza el trabajo `apply`.

Los cambios destructivos requieren una decisión más. Solo se aplican cuando la
persona que lanza el workflow selecciona `allow_destructive`. En caso contrario,
un plan que contenga alguno se rechaza por completo, con estado `4`.

<a id="why-the-plan-can-be-trusted"></a>
## Por qué se puede confiar en el plan

`apply --plan` comprueba el fichero antes de la primera escritura. Rechaza el plan
cuando:

- se generó con una configuración distinta de `octoform.yml`, que `--config` fija;
- la política, o un fichero que importa, ya no es el mismo;
- lo generó otra cuenta, otra App u otra versión de Octoform;
- ha caducado. Aquí quien aprueba dispone de 120 minutos;
- GitHub ha cambiado desde que se generó el plan.

Un plan rechazado no escribe nada. Vuelve a lanzar el workflow para obtener uno
nuevo.

El fichero no está firmado. Cualquiera que pueda cambiar el workflow o sus
artefactos puede cambiar lo que se aplica, así que protege la rama por defecto del
repositorio de la política.

<a id="after-the-run"></a>
## Después de la ejecución

El trabajo termina con `0` cuando todo se ha aplicado. Cualquier otro estado
significa que queda algo. Vuelve a lanzar el workflow: el plan nuevo muestra qué.
