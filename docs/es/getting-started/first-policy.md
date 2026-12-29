---
title: Escribir la primera política
description: Crea un octoform.yml acotado que gestiona un solo ajuste de repositorio y deja intacto todo lo omitido.
---

Empieza por un ajuste reversible. Una política pequeña permite ver con facilidad
la relación entre la intención declarada, el estado observado en GitHub y el plan
resultante.

> [!TIP]
> **Parte de lo que ya tienes**
>
> Desde la `1.1.0`, [`octoform init`](../commands/init.md) escribe una
> configuración a partir de una cuenta que ya tiene ajustes. Esta página escribe
> una a mano, lo que muestra cómo funciona una política.

<a id="create-octoformyml"></a>
## Crea `octoform.yml`

```yaml title="octoform.yml"
owner: your-account

defaults:
  merge:
    delete_branch_on_merge: true
```

Sustituye `your-account` por el login propietario de los repositorios. Octoform
pregunta a GitHub si ese login representa una cuenta personal o una
organización; la configuración no duplica ese dato.

Empieza con una sola cuenta. Cuando una segunda necesite la misma política, mueve
ambas bajo `owners` y deja la parte compartida en la raíz:

```yaml title="octoform.yml"
version: 1

defaults:
  merge:
    delete_branch_on_merge: true

owners:
  your-account: {}
  your-other-account: {}
```

Se admiten las dos formas y un fichero de una sola cuenta conserva exactamente su
significado, así que no hay nada que migrar hasta que quieras hacerlo.
[`octoform config migrate`](../commands/config.md) hace la conversión, con vista
previa por defecto y conservando tus comentarios. Consulta la
[composición de documentos](../configuration/document-composition.md) para
`owners`, `policies` y las importaciones.

<a id="what-this-policy-means"></a>
## Qué significa esta política

- `delete_branch_on_merge` debe estar activado en los repositorios gestionados
  que se seleccionen.
- Ningún ajuste omitido se gestiona.
- El fichero no desactiva funciones ausentes, no elimina conjuntos de reglas
  (rulesets), no reemplaza temas ni deduce valores predeterminados de la
  organización.

La omisión es una frontera de seguridad, no un valor por defecto. `false` pide
explícitamente a Octoform que mantenga desactivado un ajuste booleano; omitirlo
le pide que no toque ese ajuste.

<a id="keep-the-first-selection-narrow"></a>
## Mantén acotada la primera selección

La política usa `defaults`, así que puede describir todos los repositorios
seleccionados. El primer comando añadirá `--repo` para limitar el descubrimiento
y la planificación a un repositorio conocido, sin cambiar la política
reutilizable.

Elige un repositorio en el que sea aceptable activar el borrado automático de
ramas tras el merge. Puede que el repositorio ya cumpla la política; un plan sin
cambios es un resultado válido y útil.

<a id="configuration-failures-are-read-only"></a>
## Los errores de configuración no escriben nada

`plan` carga las importaciones, valida la forma de la configuración, resuelve el
propietario y obtiene el estado de GitHub antes de producir cambios. Un error de
sintaxis o de validación detiene el comando antes de cualquier modificación.

<a id="next-step"></a>
## Siguiente paso

[Genera e interpreta el primer plan](first-plan.md).
