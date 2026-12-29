---
title: Política mínima
description: Descarga la configuración de Octoform más pequeña que produce un plan con modificaciones.
---

Esta política gestiona un ajuste de merge explícito en todos los repositorios
seleccionados del propietario. Todo lo demás queda sin gestionar.

<a id="configuration"></a>
## Configuración

```yaml title="octoform.yml" file="_examples/minimal/octoform.yml"
# The smallest configuration that does something: one policy, applied to
# every repository the owner has, nothing else managed.
#
# `org-name` is a placeholder, not a real account — replace it with your own
# organization or personal account before running this:
#   export GITHUB_TOKEN=...
#   octoform plan --config octoform.yml

owner: org-name

defaults:
  merge:
    delete_branch_on_merge: true
```

<a id="adapt-and-review"></a>
## Adapta y revisa

1. Sustituye `org-name` por una organización o cuenta personal que el token pueda
   inspeccionar.
2. Ejecuta `octoform plan --config octoform.yml`.
3. Confirma que todos los repositorios listados deben borrar su rama de origen
   después de fusionar una pull request.

Omitir otro ajuste no lo restablece. En este ejemplo, Octoform gestiona
únicamente `merge.delete_branch_on_merge`.

<a id="expected-plan"></a>
## Plan esperado

Los repositorios que ya tienen activado el borrado automático de ramas no
producen cambios. Los demás seleccionados producen una actualización propuesta.
Si Octoform no puede leer el ajuste actual o demostrar que la modificación está
disponible, informa de una operación bloqueada en lugar de adivinar.
